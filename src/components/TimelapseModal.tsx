import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, Maximize, Minus, Pause, Play, Plus, RotateCcw, Save, SkipBack, SkipForward, Trash2 } from 'lucide-react';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog';
import { ChoiceSelect } from './ui/choice-select';
import { TIMELAPSE_QUALITIES, readTimelapseQuality, replayDate, writeTimelapseQuality, type ReplayData, type ReplayFrame, type TimelapseQuality } from '@/game/timelapse';
import { MAX_SAVED_TIMELAPSES, deleteTimelapse, listTimelapses, saveTimelapse, type SavedTimelapse } from '@/game/timelapseStore';
import { formatPopulation, formatTroops } from '@/game/demographics';

const SEA = [22, 38, 58], LAND = [118, 116, 104];
const VIDEO = { '360p': [640, 360], '720p': [1280, 720], '1080p': [1920, 1080] } as const;
type VideoSize = keyof typeof VIDEO;

/** Paints one frame letterboxed into (W,H) with crisp cells and unit markers. */
function paint(ctx: CanvasRenderingContext2D, W: number, H: number, data: ReplayData, frame: ReplayFrame, base: HTMLCanvasElement, step = 1) {
  const bw = Math.ceil(data.w / step), bh = Math.ceil(data.h / step);
  base.width = bw; base.height = bh;
  const bctx = base.getContext('2d')!, img = bctx.createImageData(bw, bh), px = img.data;
  for (let c = 0; c < bw * bh; c++) {
    const id = frame.owner[Math.min(data.h - 1, Math.floor(c / bw) * step) * data.w + Math.min(data.w - 1, (c % bw) * step)] ?? -2, col = frame.countries[id]?.color ?? (id === -1 ? LAND : SEA);
    px[c * 4] = col[0]!; px[c * 4 + 1] = col[1]!; px[c * 4 + 2] = col[2]!; px[c * 4 + 3] = 255;
  }
  bctx.putImageData(img, 0, 0);
  const s = Math.min(W / data.w, H / data.h), ox = (W - data.w * s) / 2, oy = (H - data.h * s) / 2;
  ctx.fillStyle = `rgb(${SEA.join(',')})`; ctx.fillRect(0, 0, W, H);
  ctx.imageSmoothingEnabled = false; ctx.drawImage(base, 0, 0, bw, bh, ox, oy, data.w * s, data.h * s);
  const r = Math.max(2, W / 400);
  ctx.lineWidth = Math.max(1, r / 3); ctx.strokeStyle = '#111';
  for (const u of frame.units) {
    const country = frame.countries[u.country]; if (u.cell < 0 || !country) continue;
    const x = ox + (u.cell % data.worldW + 0.5) / data.worldW * data.w * s, y = oy + (Math.floor(u.cell / data.worldW) + 0.5) / data.worldH * data.h * s;
    ctx.fillStyle = u.fighting ? '#e23b3b' : `rgb(${country.color.join(',')})`;
    ctx.fillRect(x - r, y - r, r * 2, r * 2); ctx.strokeRect(x - r, y - r, r * 2, r * 2);
  }
}

export function TimelapseModal({ live, onClose }: { live: ReplayData; onClose: () => void }) {
  const [data, setData] = useState(live), [savedId, setSavedId] = useState<string | null>(null);
  const [index, setIndex] = useState(0), [playing, setPlaying] = useState(false), [speed, setSpeed] = useState(1);
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const [view, setView] = useState({ z: 1, x: 0, y: 0 });
  const [saved, setSaved] = useState<SavedTimelapse[]>([]), [note, setNote] = useState('');
  const [quality, setQuality] = useState<TimelapseQuality>(() => readTimelapseQuality() === 'standard' ? 'fullhd' : readTimelapseQuality());
  const [video, setVideo] = useState<VideoSize>('1080p'), [exporting, setExporting] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null), base = useRef<HTMLCanvasElement | null>(null);
  const viewRef = useRef(view); viewRef.current = view;
  const frame = data.frames[index];
  const W = Math.min(1920, Math.max(960, data.w * 4)), H = Math.round(W * data.h / data.w);
  const refresh = useCallback(() => { listTimelapses().then(setSaved).catch(() => setNote('Saved replays are unavailable in this browser.')); }, []);
  useEffect(refresh, [refresh]);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => setIndex(i => {
      if (i >= data.frames.length - 1) { setPlaying(false); return i; }
      return i + 1;
    }), 700 / speed);
    return () => window.clearInterval(timer);
  }, [playing, speed, data]);
  useEffect(() => {
    const ctx = canvas?.getContext('2d');
    if (!ctx || !frame) return;
    base.current ??= document.createElement('canvas');
    paint(ctx, W, H, data, frame, base.current, Math.max(1, Math.round(data.w / Math.min(data.w, TIMELAPSE_QUALITIES[quality].w))));
  }, [canvas, frame, data, W, H, quality]);
  // Zoom keeps the point under the cursor fixed; offsets are in container pixels.
  const zoomAt = useCallback((px: number, py: number, next: number) => setView(v => {
    const z = Math.min(8, Math.max(1, next)), k = z / v.z;
    if (z === 1) return { z: 1, x: 0, y: 0 };
    return { z, x: px - (px - v.x) * k, y: py - (py - v.y) * k };
  }), []);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect(), dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1);
      zoomAt(e.clientX - rect.left, e.clientY - rect.top, viewRef.current.z * Math.exp(-dy * 0.0025));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt, frame !== undefined]);
  const pointers = useRef(new Map<number, { x: number; y: number }>()), pinch = useRef(0);
  const onDown = (e: React.PointerEvent) => { e.currentTarget.setPointerCapture(e.pointerId); pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); };
  const onMove = (e: React.PointerEvent) => {
    const p = pointers.current, prev = p.get(e.pointerId); if (!prev) return;
    p.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (p.size === 2) {
      const [a, b] = [...p.values()] as [{ x: number; y: number }, { x: number; y: number }];
      const d = Math.hypot(a.x - b.x, a.y - b.y), rect = box.current!.getBoundingClientRect();
      if (pinch.current) zoomAt((a.x + b.x) / 2 - rect.left, (a.y + b.y) / 2 - rect.top, viewRef.current.z * d / pinch.current);
      pinch.current = d;
    } else if (viewRef.current.z > 1) setView(v => ({ ...v, x: v.x + e.clientX - prev.x, y: v.y + e.clientY - prev.y }));
  };
  const onUp = (e: React.PointerEvent) => { pointers.current.delete(e.pointerId); pinch.current = 0; };
  const zoomCenter = (f: number) => { const r = box.current?.getBoundingClientRect(); if (r) zoomAt(r.width / 2, r.height / 2, view.z * f); };

  const load = (d: ReplayData, id: string | null) => { setPlaying(false); setData(d); setSavedId(id); setIndex(0); setView({ z: 1, x: 0, y: 0 }); };
  const save = async () => {
    try { await saveTimelapse(live); setNote('Timelapse saved.'); refresh(); }
    catch (e) { setNote(e instanceof Error && e.message === 'full' ? `All ${MAX_SAVED_TIMELAPSES} slots are full — delete one first.` : 'Could not save this timelapse.'); }
  };
  const remove = async (id: string) => {
    if (!window.confirm('Delete this saved timelapse?')) return;
    await deleteTimelapse(id); if (savedId === id) load(live, null); refresh();
  };
  const exportVideo = async () => {
    const [vw, vh] = VIDEO[video], out = document.createElement('canvas'); out.width = vw; out.height = vh;
    const ctx = out.getContext('2d'); if (!ctx || typeof MediaRecorder === 'undefined') { setNote('Video export is not supported in this browser.'); return; }
    setPlaying(false); setExporting(0);
    const mime = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m)) ?? 'video/webm';
    const rec = new MediaRecorder(out.captureStream(30), { mimeType: mime, videoBitsPerSecond: vw * vh * 4 }), chunks: Blob[] = [];
    rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    const done = new Promise<void>(r => { rec.onstop = () => r(); });
    const tmp = document.createElement('canvas'); rec.start();
    for (let i = 0; i < data.frames.length; i++) {
      const f = data.frames[i]!; paint(ctx, vw, vh, data, f, tmp);
      ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(0, 0, vw, vh * 0.07);
      ctx.fillStyle = '#fff'; ctx.font = `600 ${Math.round(vh * 0.04)}px sans-serif`; ctx.textBaseline = 'middle';
      ctx.fillText(`${data.scenarioName} · ${replayDate(data.startDate, f.tick)}`, vh * 0.03, vh * 0.035);
      setExporting(Math.round(i / data.frames.length * 100));
      await new Promise(r => setTimeout(r, 140));
    }
    rec.stop(); await done; setExporting(null);
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(chunks, { type: mime }));
    a.download = `timelapse-${video}.${mime.includes('mp4') ? 'mp4' : 'webm'}`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };

  const top = frame?.countries.map((country, id) => ({ ...country, id })).filter(c => c.cells > 0).sort((a, b) => b.cells - a.cells).slice(0, 5) ?? [];
  const total = frame?.countries.reduce((n, c) => n + c.cells, 0) ?? 1;
  const events = data.events.filter(e => e.tick <= (frame?.tick ?? 0)).slice(-3).reverse();
  const seek = (i: number) => { setPlaying(false); setIndex(i); };
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="game-root z-[120] max-h-[94dvh] w-[calc(100vw-1rem)] max-w-3xl gap-3 overflow-y-auto rounded-md p-4 sm:p-5">
      <div className="pr-8"><DialogTitle>Timelapse</DialogTitle><DialogDescription>{data.scenarioName} · {TIMELAPSE_QUALITIES[data.quality ?? 'standard'].label}{savedId ? ' · saved replay' : ''}</DialogDescription></div>
      {frame ? <>
        <div className="flex flex-wrap justify-between gap-2 text-sm tabular-nums"><strong>{replayDate(data.startDate, frame.tick)}</strong><span className="text-muted-foreground">Day {frame.tick} · {frame.wars} wars</span></div>
        <div ref={box} className="relative overflow-hidden rounded-sm touch-none cursor-grab" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onDoubleClick={() => setView({ z: 1, x: 0, y: 0 })}>
          <canvas ref={setCanvas} aria-label="Historical territory and army positions" width={W} height={H} className="block max-h-[28dvh] w-full origin-top-left object-contain sm:max-h-[38dvh]" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }} />
          <div className="absolute right-1 top-1 flex flex-col gap-1">
            <Button size="icon" variant="secondary" className="size-8" aria-label="Zoom in" onClick={() => zoomCenter(1.5)}><Plus /></Button>
            <Button size="icon" variant="secondary" className="size-8" aria-label="Zoom out" onClick={() => zoomCenter(1 / 1.5)}><Minus /></Button>
            <Button size="icon" variant="secondary" className="size-8" aria-label="Reset view" onClick={() => setView({ z: 1, x: 0, y: 0 })}><Maximize /></Button>
          </div>
        </div>
        <input type="range" aria-label="Timelapse timeline" min={0} max={Math.max(0, data.frames.length - 1)} value={index} onChange={e => seek(Number(e.target.value))} className="hud-range w-full" />
        <div className="flex items-center justify-between gap-1">
          <div className="flex gap-1">
            <Button size="icon" variant="outline" title="Restart replay" aria-label="Restart replay" onClick={() => seek(0)}><RotateCcw /></Button>
            <Button size="icon" variant="ghost" title="Previous frame" aria-label="Previous frame" disabled={index === 0} onClick={() => seek(Math.max(0, index - 1))}><SkipBack /></Button>
            <Button size="icon" title={playing ? 'Pause replay' : 'Play replay'} aria-label={playing ? 'Pause replay' : 'Play replay'} disabled={data.frames.length < 2} onClick={() => { if (index === data.frames.length - 1) setIndex(0); setPlaying(p => !p); }}>{playing ? <Pause /> : <Play />}</Button>
            <Button size="icon" variant="ghost" title="Next frame" aria-label="Next frame" disabled={index === data.frames.length - 1} onClick={() => seek(Math.min(data.frames.length - 1, index + 1))}><SkipForward /></Button>
          </div>
          <ChoiceSelect label="Replay speed" value={speed} onChange={setSpeed} className="w-20" options={[1, 2, 5, 10].map(value => ({ value, label: `${value}×` }))} />
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-2">
          <ChoiceSelect label="Video quality" value={video} onChange={v => setVideo(v as VideoSize)} className="w-24" options={(Object.keys(VIDEO) as VideoSize[]).map(value => ({ value, label: value }))} />
          <Button variant="outline" disabled={exporting !== null || data.frames.length < 2} onClick={exportVideo}><Download />{exporting === null ? 'Export video' : `Exporting ${exporting}%`}</Button>
          {!savedId && <Button variant="outline" onClick={save}><Save />Save ({saved.length}/{MAX_SAVED_TIMELAPSES})</Button>}
        </div>
        <div className="flex flex-col gap-1.5">{top.map(c => <div key={c.id} className="grid grid-cols-[minmax(0,1fr)_5rem] items-center gap-2 text-xs"><div className="min-w-0"><span className="block truncate">{c.name}</span><progress aria-label={`${c.name} territory`} value={c.cells} max={Math.max(1, total)} className="replay-territory h-1.5 w-full" /></div><span className="text-right tabular-nums">{(c.cells / Math.max(1, total) * 100).toFixed(1)}%</span></div>)}</div>
        <div className="text-xs text-muted-foreground">Military losses {formatTroops(frame.countries.reduce((n, c) => n + c.military, 0))} · Civilian losses {formatPopulation(frame.countries.reduce((n, c) => n + c.civilian, 0))}</div>
        <div className="flex flex-col gap-1 border-t border-border pt-2">{events.map(e => <Button key={e.id} variant="ghost" className="h-auto justify-start whitespace-normal px-1 py-1 text-left text-xs" onClick={() => { const i = data.frames.findIndex(f => f.tick >= e.tick); seek(i < 0 ? data.frames.length - 1 : i); }} title={e.text}><span className="shrink-0 text-muted-foreground">Day {e.tick}</span><span>{e.title}</span></Button>)}</div>
      </> : <p className="py-8 text-center text-sm text-muted-foreground">No recorded days yet.</p>}
      {note && <p role="status" className="text-xs text-muted-foreground">{note}</p>}
      <div className="flex flex-col gap-1 border-t border-border pt-2">
        <div className="flex items-center justify-between gap-2 text-sm"><strong>Saved timelapses</strong>{savedId && <Button size="sm" variant="ghost" onClick={() => load(live, null)}>Back to current game</Button>}</div>
        {saved.length === 0 && <p className="text-xs text-muted-foreground">None saved yet.</p>}
        {saved.map(s => <div key={s.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-xs">
          <button type="button" className="min-w-0 truncate text-left hover:underline" onClick={() => load(s.data, s.id)}>{s.data.scenarioName} · {s.data.frames.at(-1)?.tick ?? 0} days · {TIMELAPSE_QUALITIES[s.data.quality ?? 'standard'].label} · {new Date(s.savedAt).toLocaleDateString()}</button>
          <Button size="icon" variant="ghost" className="size-8 shrink-0" aria-label={`Delete ${s.data.scenarioName} timelapse`} onClick={() => remove(s.id)}><Trash2 /></Button>
        </div>)}
        <div className="mt-1"><ChoiceSelect label="Map quality" value={quality} onChange={q => { setQuality(q as TimelapseQuality); writeTimelapseQuality(q as TimelapseQuality); }} className="w-full" options={(Object.keys(TIMELAPSE_QUALITIES) as TimelapseQuality[]).map(value => ({ value, label: `Map ${TIMELAPSE_QUALITIES[value].label}` }))} /></div>
      </div>
    </DialogContent>
  </Dialog>;
}

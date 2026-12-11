// One-tap alternate-history worlds: pick a region and a preset, roll, preview, play.
import { useEffect, useRef, useState } from "react";
import { Dices, Play, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { CustomMapData } from "@/game/customMap";
import { RANDOM_PRESETS, randomizeMap, riverMask, type RandomPresetId, type RandomWorld } from "@/game/scenarioRandomizer";

const BASES = [["europe", "Europe"], ["world", "World"], ["asia", "Asia"], ["africa", "Africa"], ["americas", "The Americas"], ["northAmerica", "North America"], ["southAmerica", "South America"], ["middleEast", "Middle East"], ["islands", "Fantasy islands"]] as const;

export function RandomizerModal({ onClose, onPlay }: { onClose: () => void; onPlay: (map: CustomMapData) => void }) {
  const [base, setBase] = useState<string>("europe");
  const [preset, setPreset] = useState<RandomPresetId>("powers");
  const [world, setWorld] = useState<RandomWorld | null>(null);
  const [invent, setInvent] = useState(true);
  const [realBorders, setRealBorders] = useState(false);
  const [count, setCount] = useState(0); // 0 = preset default
  const [busy, setBusy] = useState("");
  const canvases = useRef(new Map<string, CustomMapData>());
  const preview = useRef<HTMLCanvasElement>(null);

  async function roll(baseId = base, presetId = preset) {
    if (busy) return;
    setBusy("Preparing the map");
    try {
      const key = `${baseId}:${realBorders}`;
      let canvas = canvases.current.get(key);
      if (!canvas) {
        const { REGION_TEMPLATES, loadTemplate } = await import("@/game/customTemplates");
        const def = REGION_TEMPLATES.find((t) => t.id === baseId);
        if (!def) return;
        canvas = (await loadTemplate(def, realBorders, setBusy)).map;
        canvases.current.set(key, canvas);
      }
      setBusy("Drawing borders");
      await new Promise((r) => setTimeout(r, 30)); // let the status paint before the heavy pass
      setWorld(randomizeMap(canvas, presetId, Math.floor(Math.random() * 0xffffffff), { geography: invent ? "invented" : "real", borders: realBorders ? "real" : "organic", ...(count ? { count } : {}) }));
    } catch {
      setWorld(null);
      setBusy("");
      const { toast } = await import("sonner");
      toast("Could not build that world — try another region");
      return;
    }
    setBusy("");
  }

  useEffect(() => {
    const el = preview.current, m = world?.map;
    if (!el || !m) return;
    const pw = Math.min(m.w, 320), ph = Math.max(1, Math.round((pw * m.h) / m.w));
    el.width = pw; el.height = ph;
    const ctx = el.getContext("2d");
    if (!ctx) return;
    const img = ctx.createImageData(pw, ph);
    const rgb = m.countries.map((c) => [parseInt(c.color.slice(1, 3), 16), parseInt(c.color.slice(3, 5), 16), parseInt(c.color.slice(5, 7), 16)] as const);
    const water = riverMask(m);
    for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) {
      const sx = Math.min(m.w - 1, Math.floor((x * m.w) / pw)), sy = Math.min(m.h - 1, Math.floor((y * m.h) / ph));
      const v = m.cells[sy * m.w + sx] ?? -2, c = v >= 0 ? rgb[v] : undefined, o = (y * pw + x) * 4;
      const edge = v >= 0 && (m.cells[sy * m.w + Math.min(m.w - 1, sx + Math.ceil(m.w / pw))] !== v || m.cells[Math.min(m.h - 1, sy + Math.ceil(m.h / ph)) * m.w + sx] !== v);
      const cell = sy * m.w + sx, high = m.mountains?.[cell] ?? 0, k = edge ? 0.55 : high >= 200 ? 0.72 : high >= 100 ? 0.86 : 1;
      if (water[cell] && v >= 0) { img.data[o] = 70; img.data[o + 1] = 150; img.data[o + 2] = 225; img.data[o + 3] = 255; continue; }
      img.data[o] = (c ? c[0] : v === -1 ? 120 : 22) * k; img.data[o + 1] = (c ? c[1] : v === -1 ? 120 : 36) * k; img.data[o + 2] = (c ? c[2] : v === -1 ? 110 : 56) * k; img.data[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }, [world]);

  return (
    <div className="absolute inset-0 z-[70] flex items-center justify-center bg-background/70 p-4 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" aria-labelledby="random-title" className="hud-panel flex max-h-[88dvh] w-full max-w-sm flex-col gap-2 overflow-y-auto overscroll-contain p-3">
        <div className="flex items-center justify-between"><h2 id="random-title" className="text-base font-semibold">Random world</h2><Button variant="ghost" size="icon" aria-label="Close random world" onClick={onClose}><X /></Button></div>
        <label className="flex flex-col gap-1 text-[10px] uppercase text-muted-foreground">Region
          <select value={base} disabled={!!busy} onChange={(e) => { setBase(e.target.value); setWorld(null); }} className="h-8 rounded-md border border-input bg-background px-2 text-xs normal-case text-foreground">
            {BASES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <span className="text-[10px] uppercase text-muted-foreground">Preset</span>
        <div role="group" aria-label="Preset" className="flex flex-col gap-1">
          {RANDOM_PRESETS.map((p) => (
            <Button key={p.id} variant={preset === p.id ? "default" : "outline"} aria-pressed={preset === p.id} disabled={!!busy} className="h-auto min-h-9 flex-col items-start gap-0 whitespace-normal px-2 py-1 text-left" onClick={() => { setPreset(p.id); setWorld(null); }}>
              <span className="text-xs font-semibold">{p.label}</span><span className="text-[10px] opacity-75">{p.blurb}</span>
            </Button>
          ))}
        </div>
        <label className="flex flex-col gap-1 text-xs">
          <span className="text-[10px] uppercase text-muted-foreground">Countries: {count || "preset default"}</span>
          <input type="range" min={1} max={200} value={count || 1} aria-label="Number of countries" disabled={!!busy} onChange={(e) => { const v = Number(e.target.value); setCount(v < 2 ? 0 : v); setWorld(null); }} className="accent-primary" />
        </label>
        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" checked={invent} disabled={!!busy} onChange={(e) => { setInvent(e.target.checked); setWorld(null); }} className="size-4 accent-primary" />
          Invent new rivers and mountains
        </label>
        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" checked={realBorders} disabled={!!busy} onChange={(e) => { setRealBorders(e.target.checked); setWorld(null); }} className="size-4 accent-primary" />
          Keep real borders (swap country identities)
        </label>
        {world && <>
          <canvas ref={preview} aria-label="Preview of the generated world" className="w-full rounded border border-border [image-rendering:pixelated]" />
          <p className="text-xs font-semibold">{world.summary}</p>
          <p className="text-xs text-muted-foreground">{world.briefing}</p>
        </>}
        {busy && <p role="status" className="text-xs text-muted-foreground">{busy}…</p>}
        <div className="grid shrink-0 grid-cols-2 gap-1.5">
          <Button variant="outline" disabled={!!busy} onClick={() => void roll()}><Dices />{world ? "Roll again" : "Roll"}</Button>
          <Button disabled={!world || !!busy} onClick={() => world && onPlay(world.map)}><Play />Play</Button>
        </div>
      </div>
    </div>
  );
}

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Maximize, Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  SEA_CELL, countryAnchors, deleteLandmass, fillRegion,
  type CustomMapData,
} from "@/game/customMap";
import { clipLandLines, landRuns } from "@/game/customFeatures";
import { CLICK_TOOLS, paintStudioSegment, type PaintLayer, type Tool } from "./studioEditing";
import { SelectionOverlay } from "./SelectionOverlay";
import type { Selection, SelectionTransform } from "@/game/customSelection";
import { studioPalette, studioPixel, type Rgb } from "./studioColor";

export type { Tool } from "./studioEditing";
export type PlacementTool = "city" | "fort" | "silo" | "sam" | "airport" | "ford" | "bridge" | "remove" | "island";

export interface StudioSurfaceProps {
  map: CustomMapData;
  ground: Uint8Array;
  revision: number;
  labelsRev: number;
  tool: Tool;
  brushSize: number;
  selected: number | null;
  landJoins: boolean;
  biome: number;
  bridgeStart: number | null;
  allied?: boolean | undefined;
  onTransformSelection: (selection: Selection, transform: SelectionTransform, move: boolean, includeOcean: boolean) => void;
  onStroke: (before: Map<number, number>, layer: PaintLayer) => void;
  onSelect: (idx: number | null) => void;
  onCapital: (country: number, cell: number) => void;
  onPlace: (tool: PlacementTool, cell: number) => void;
  onRiver: (points: [number, number][]) => void;
  onHint: (msg: string) => void;
}

type Props = StudioSurfaceProps;
const MIN_K = 0.05, MAX_K = 40;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Editable flat map: one pixel per cell, wheel/pinch zoom and the shared studio tools. */
export function StudioCanvas(p: Props) {
  const { map, ground } = p;
  const clipId = useId();
  const landMask = useMemo(() => landRuns(map).map(([x,y,w]) => `M${x},${y}h${w}v1h-${w}z`).join(""), [map, p.revision, p.labelsRev]);
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<ImageData | null>(null);
  const bufRef = useRef<Uint32Array | null>(null);
  const colorsRef = useRef<Rgb[]>([]);
  const groupRef = useRef<Int16Array>(new Int16Array(0));
  const dirty = useRef<Set<number>>(new Set());
  const raf = useRef(0);
  const [view, setView] = useState({ k: 1, x: 0, y: 0 });
  const viewRef = useRef(view); viewRef.current = view;
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);
  const props = useRef(p); props.current = p;
  const spaceHeld = useRef(false);
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || (e.target as HTMLElement).closest('input,textarea,select,[contenteditable="true"]')) return;
      e.preventDefault(); spaceHeld.current = true;
    };
    const up = (e: KeyboardEvent) => { if (e.code === "Space") spaceHeld.current = false; };
    const blur = () => { spaceHeld.current = false; pointers.current.clear(); gesture.current = null; };
    window.addEventListener("keydown", down); window.addEventListener("keyup", up); window.addEventListener("blur", blur);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", blur); };
  }, []);

  const cellColor = useCallback((i: number) => studioPixel(map, ground, i, props.current.selected, colorsRef.current, groupRef.current), [map, ground]);
  const drawAll = useCallback(() => {
    const cv = canvasRef.current, ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;
    if (!imgRef.current || imgRef.current.width !== map.w || imgRef.current.height !== map.h) {
      imgRef.current = ctx.createImageData(map.w, map.h);
      bufRef.current = new Uint32Array(imgRef.current.data.buffer);
    }
    const buf = bufRef.current!;
    for (let i = 0; i < buf.length; i++) buf[i] = cellColor(i);
    ctx.putImageData(imgRef.current, 0, 0); dirty.current.clear();
  }, [map, cellColor]);

  const flush = useCallback(() => {
    raf.current = 0;
    const cv = canvasRef.current, img = imgRef.current, buf = bufRef.current;
    if (!cv || !img || !buf || !dirty.current.size) return;
    let x0 = map.w, y0 = map.h, x1 = -1, y1 = -1;
    for (const i of dirty.current) {
      buf[i] = cellColor(i);
      const x = i % map.w, y = (i / map.w) | 0;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    dirty.current.clear();
    cv.getContext("2d")?.putImageData(img, 0, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
  }, [map, cellColor]);
  const mark = useCallback((i: number) => {
    const d = dirty.current, w = map.w, n = map.cells.length;
    d.add(i); if (i % w > 0) d.add(i - 1); if (i % w < w - 1) d.add(i + 1); if (i >= w) d.add(i - w); if (i + w < n) d.add(i + w);
    if (!raf.current) raf.current = requestAnimationFrame(flush);
  }, [map, flush]);

  useEffect(() => {
    const palette = studioPalette(map, !!p.allied);
    groupRef.current = palette.groups; colorsRef.current = palette.colors;
    drawAll();
  }, [map, p.revision, p.labelsRev, p.selected, p.allied, drawAll]);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const fit = useCallback(() => {
    const el = wrapRef.current; if (!el) return;
    const W = el.clientWidth, H = el.clientHeight, k = Math.min(W / map.w, H / map.h) * 0.98;
    setView({ k, x: (W - map.w * k) / 2, y: (H - map.h * k) / 2 });
  }, [map]);
  useEffect(() => { fit(); }, [fit]);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let w = el.clientWidth, h = el.clientHeight;
    const ro = new ResizeObserver(() => {
      const nw = el.clientWidth, nh = el.clientHeight;
      if (nw === w && nh === h) return;
      setView((v) => ({ ...v, x: v.x + (nw - w) / 2, y: v.y + (nh - h) / 2 })); w = nw; h = nh;
    });
    ro.observe(el); return () => ro.disconnect();
  }, []);
  const zoomAt = useCallback((px: number, py: number, factor: number) => {
    setView((v) => { const k = clamp(v.k * factor, MIN_K, MAX_K), f = k / v.k; return { k, x: px - (px - v.x) * f, y: py - (py - v.y) * f }; });
  }, []);
  useEffect(() => {
    const el = wrapRef.current; if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault(); const r = el.getBoundingClientRect();
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1);
      zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-dy * 0.0015));
    };
    el.addEventListener("wheel", onWheel, { passive: false }); return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<
    | { kind: "pan"; sx: number; sy: number; vx: number; vy: number; moved: boolean }
    | { kind: "paint"; last: { x: number; y: number }; rec: Map<number, number>; layer: PaintLayer; river?: [number, number][] }
    | { kind: "pinch"; d0: number; k0: number; cx: number; cy: number } | null>(null);
  const local = (e: { clientX: number; clientY: number }) => {
    const r = wrapRef.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const toCell = (pt: { x: number; y: number }) => ({ x: (pt.x - viewRef.current.x) / viewRef.current.k, y: (pt.y - viewRef.current.y) / viewRef.current.k });
  const cellAt = (c: { x: number; y: number }) => {
    const x = Math.floor(c.x), y = Math.floor(c.y); return x < 0 || y < 0 || x >= map.w || y >= map.h ? -1 : y * map.w + x;
  };
  const paintSeg = (a: { x: number; y: number }, b: { x: number; y: number }, g: { rec: Map<number, number>; layer: PaintLayer }) => {
    const q = props.current;
    const layer = paintStudioSegment(map, { tool: q.tool, selected: q.selected, landJoins: q.landJoins, biome: q.biome, brushSize: q.brushSize }, a, b, g.rec, mark);
    if (layer) g.layer = layer;
  };
  const clickTool = (c: { x: number; y: number }) => {
    const { tool, selected, onStroke, onSelect, onCapital, onPlace, onHint } = props.current;
    const i = cellAt(c); if (i < 0) return;
    const v = map.cells[i];
    if (tool === "pick" || tool === "pan") { onSelect(v >= 0 ? v : null); return; }
    if (tool === "capital") { if (v < 0) { onHint("Place a capital on a country's land"); return; } onCapital(v, i); return; }
    if (["city", "fort", "silo", "sam", "airport", "ford", "bridge", "remove", "island"].includes(tool)) { onPlace(tool as Parameters<Props["onPlace"]>[0], i); return; }
    const rec = new Map<number, number>(), record = (k: number, before: number) => { rec.set(k, before); };
    if (tool === "fill") {
      if (selected === null) { onHint("Select or create a country first"); return; }
      if (v === SEA_CELL) { onHint("Fill works on land — draw land first"); return; }
      fillRegion(map.cells, map.w, map.h, i, selected, record);
    } else if (tool === "deleteLand") {
      if (v === SEA_CELL) { onHint("Tap a landmass to sink it"); return; }
      deleteLandmass(map.cells, map.w, map.h, i, record);
    }
    if (rec.size) { if (rec.size > 20000) drawAll(); else for (const k of rec.keys()) mark(k); onStroke(rec, "cells"); }
  };

  const onDown = (e: React.PointerEvent) => {
    if ((e.target as Element).closest('[data-studio-controls],button,input,select,textarea')) return;
    const selectionSurface = (e.target as Element).closest('[aria-label="Map selection surface"]');
    (selectionSurface ?? e.currentTarget).setPointerCapture(e.pointerId);
    const pt = local(e); pointers.current.set(e.pointerId, pt);
    if (pointers.current.size === 2) {
      const g = gesture.current;
      if (g?.kind === "paint" && g.rec.size) props.current.onStroke(g.rec, g.layer);
      const [a, b] = [...pointers.current.values()], c = toCell({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      gesture.current = { kind: "pinch", d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, k0: viewRef.current.k, cx: c.x, cy: c.y }; return;
    }
    if (pointers.current.size > 2) return;
    const { tool, selected, onHint } = props.current;
    if (spaceHeld.current || e.button === 1 || e.button === 2 || CLICK_TOOLS.has(tool)) {
      gesture.current = { kind: "pan", sx: pt.x, sy: pt.y, vx: viewRef.current.x, vy: viewRef.current.y, moved: false }; return;
    }
    if (tool === "select" || tool === "landmass") { gesture.current = null; return; }
    if (tool === "country" && selected === null) {
      onHint("Select or create a country to paint"); gesture.current = { kind: "pan", sx: pt.x, sy: pt.y, vx: viewRef.current.x, vy: viewRef.current.y, moved: false }; return;
    }
    const c = toCell(pt), rec = new Map<number, number>();
    gesture.current = { kind: "paint", last: c, rec, layer: "cells", ...(tool === "river" ? { river: [[c.x, c.y]] } : {}) };
    if (tool !== "river") paintSeg(c, c, gesture.current);
  };
  const onMove = (e: React.PointerEvent) => {
    const pt = local(e), c = toCell(pt);
    if (props.current.tool !== "select" && props.current.tool !== "landmass" && (e.pointerType !== "touch" || gesture.current?.kind === "paint")) setHover(c);
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, pt);
    const g = gesture.current; if (!g) return;
    if (g.kind === "pinch" && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()], k = clamp(g.k0 * (Math.hypot(a.x - b.x, a.y - b.y) / g.d0), MIN_K, MAX_K);
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2; setView({ k, x: mx - g.cx * k, y: my - g.cy * k });
    } else if (g.kind === "pan") {
      if (Math.hypot(pt.x - g.sx, pt.y - g.sy) > 5) g.moved = true;
      if (g.moved) setView((v) => ({ ...v, x: g.vx + pt.x - g.sx, y: g.vy + pt.y - g.sy }));
    } else if (g.kind === "paint") {
      if (g.river) {
        const last = g.river[g.river.length - 1]!;
        if (Math.hypot(c.x - last[0], c.y - last[1]) >= 0.5) g.river.push([c.x, c.y]);
      } else paintSeg(g.last, c, g);
      g.last = c;
    }
  };
  const onUp = (e: React.PointerEvent) => {
    const g = gesture.current; pointers.current.delete(e.pointerId);
    if (g?.kind === "pinch") { if (!pointers.current.size) gesture.current = null; return; }
    if (pointers.current.size) return;
    gesture.current = null; if (!g) return;
    if (g.kind === "pan" && !g.moved && e.button === 0 && !spaceHeld.current && props.current.tool !== "select" && props.current.tool !== "landmass" && e.type !== "pointercancel") clickTool(toCell(local(e)));
    if (g.kind === "paint" && g.river) { if (g.river.length > 1) props.current.onRiver(g.river); else props.current.onHint("Drag from the river's source to its mouth"); setHover(null); }
    else if (g.kind === "paint" && g.rec.size) props.current.onStroke(g.rec, g.layer);
  };

  const anchors = useMemo(() => countryAnchors(map), [map, p.labelsRev, p.revision]); // eslint-disable-line react-hooks/exhaustive-deps
  const k = view.k, pixelated = k >= 2;
  const draft = gesture.current?.kind === "paint" ? gesture.current.river : undefined;
  const point = (cell: number) => ({ x: cell % map.w + 0.5, y: Math.floor(cell / map.w) + 0.5 });
  const featureVisible = (cell: number) => map.cells[cell] !== SEA_CELL;
  return (
    <div ref={wrapRef} className="relative h-full w-full touch-none overflow-hidden bg-muted"
      style={{ cursor: p.tool === "pan" ? "grab" : CLICK_TOOLS.has(p.tool) ? "pointer" : "crosshair" }}
      onPointerDownCapture={onDown} onPointerMoveCapture={onMove} onPointerUpCapture={onUp} onPointerCancelCapture={onUp}
      onPointerLeave={() => setHover(null)} onContextMenu={(e) => e.preventDefault()}>
      <div className="absolute left-0 top-0 origin-top-left" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${k})`, width: map.w, height: map.h }}>
        <canvas aria-label="Editable map" ref={canvasRef} width={map.w} height={map.h} className="block" style={{ imageRendering: pixelated ? "pixelated" : "auto" }} />
        <svg className="pointer-events-none absolute inset-0 overflow-visible" width={map.w} height={map.h} viewBox={`0 0 ${map.w} ${map.h}`}>
          {(map.bridgesCustom ?? []).map((b, i) => { const a = point(b.a), z = point(b.b); return <line key={`bridge${i}`} x1={a.x} y1={a.y} x2={z.x} y2={z.y} stroke="#f1d49a" strokeWidth={Math.max(1, 2 / k)} strokeDasharray={`${3 / k} ${1.5 / k}`} />; })}
          <defs><clipPath id={clipId}><path d={landMask} /></clipPath></defs>
          <g clipPath={`url(#${clipId})`}>
            {(map.rivers ?? []).flatMap((r) => clipLandLines(map, r.points).map((pts,i) => <polyline key={`${r.id}-${i}`} points={pts.map(v=>v.join(",")).join(" ")} fill="none" stroke="#8fd9ff" strokeWidth={Math.max(0.65,1.25/k)} strokeLinecap="round" strokeLinejoin="round" />))}
            {draft && clipLandLines(map,draft).map((pts,i) => <polyline key={`draft${i}`} points={pts.map(v=>v.join(",")).join(" ")} fill="none" stroke="#d5f3ff" strokeWidth={Math.max(0.8,1.5/k)} strokeDasharray={`${2/k} ${1/k}`} />)}
          </g>
          {(map.rivers ?? []).flatMap((r) => r.fords.filter(featureVisible).map((c) => { const q = point(c); return <rect key={`ford${r.id}-${c}`} x={q.x - 1.5 / k} y={q.y - 1.5 / k} width={3 / k} height={3 / k} fill="#f7e2a8" stroke="#3c3224" strokeWidth={0.5 / k} />; }))}
          {anchors.map((a, i) => {
            const c = map.countries[i]; if (!c || a.cell < 0) return null;
            const fs = Math.max(2, Math.sqrt(a.count) * 0.22); if (fs * k < 8 && i !== p.selected) return null;
            const size = i === p.selected ? Math.max(fs, 12 / k) : fs;
            return <text key={i} x={a.cell % map.w} y={Math.floor(a.cell / map.w)} fontSize={size} textAnchor="middle" dominantBaseline="middle" fill="#fff" stroke="rgba(0,0,0,.65)" strokeWidth={size * 0.18} paintOrder="stroke" fontWeight={600}>{c.name}</text>;
          })}
          {map.countries.map((c, i) => {
            if (c.capital === undefined || map.cells[c.capital] !== i) return null;
            const q = point(c.capital), r = (i === p.selected ? 7 : 4.5) / k;
            return <g key={`cap${i}`} transform={`translate(${q.x} ${q.y})`}><circle r={r} fill={i === p.selected ? "#fff" : "#1b1b1b"} stroke={i === p.selected ? "#1b1b1b" : "#fff"} strokeWidth={1.2 / k} /><circle r={r * 0.4} fill={i === p.selected ? "#d1495b" : "#f5c542"} /></g>;
          })}
          {(map.cities ?? []).filter((c) => map.cells[c.cell] >= 0).map((c, i) => { const q = point(c.cell), r = 4 / k; return <g key={`city${i}`}><rect x={q.x - r} y={q.y - r} width={r * 2} height={r * 2} fill="#f4f0df" stroke="#252525" strokeWidth={1 / k} />{k > 1.4 && <text x={q.x + r * 1.5} y={q.y} fontSize={8 / k} fill="#fff" stroke="#000" strokeWidth={1.5 / k} paintOrder="stroke">{c.name}</text>}</g>; })}
          {(map.forts ?? []).filter((c) => map.cells[c.cell] >= 0).map((c, i) => { const q = point(c.cell), r = 4 / k; return <g key={`fort${i}`} stroke="#fff1c7" strokeWidth={1.4 / k}><line x1={q.x - r} y1={q.y - r} x2={q.x + r} y2={q.y + r} /><line x1={q.x + r} y1={q.y - r} x2={q.x - r} y2={q.y + r} /><text x={q.x + r} y={q.y - r} fontSize={6 / k} fill="#fff">{c.level}</text></g>; })}
          {(map.sites ?? []).filter((c) => map.cells[c.cell] >= 0).map((c, i) => { const q = point(c.cell), r = 4.5 / k; return c.kind === "silo"
            ? <polygon key={`site${i}`} points={`${q.x},${q.y - r} ${q.x + r},${q.y + r} ${q.x - r},${q.y + r}`} fill="#ff9d66" stroke="#2b211d" strokeWidth={1 / k} />
            : c.kind === "airport"
            ? <g key={`site${i}`} transform={`rotate(-20 ${q.x} ${q.y})`}><rect x={q.x - r * 1.8} y={q.y - r * 0.55} width={r * 3.6} height={r * 1.1} fill="#3a3d42" stroke="#f2f2f2" strokeWidth={1 / k} /><line x1={q.x - r * 1.3} y1={q.y} x2={q.x + r * 1.3} y2={q.y} stroke="#f2f2f2" strokeWidth={0.8 / k} strokeDasharray={`${1.5 / k} ${1.5 / k}`} /></g>
            : <g key={`site${i}`}><circle cx={q.x} cy={q.y} r={r} fill="#9ed8ff" stroke="#1d3344" strokeWidth={1 / k} /><circle cx={q.x} cy={q.y} r={r * 0.4} fill="#1d3344" /></g>; })}
          {p.bridgeStart !== null && (() => { const q = point(p.bridgeStart); return <circle cx={q.x} cy={q.y} r={6 / k} fill="none" stroke="#ffe1a1" strokeWidth={2 / k} />; })()}
          {hover && ["country", "neutral", "land", "sea", "biome", "mountain", "hills", "pass", "smooth", "island", "road", "eraseRoad"].includes(p.tool) && <circle cx={hover.x} cy={hover.y} r={Math.max(0.5, p.brushSize)} fill="none" stroke="#fff" strokeWidth={1.5 / k} strokeDasharray={`${4 / k} ${3 / k}`} />}
        </svg>
      </div>
      {(p.tool === "select" || p.tool === "landmass") && <SelectionOverlay key={p.revision} map={map} tool={p.tool} view={view} isNavigating={() => gesture.current?.kind === "pan" || gesture.current?.kind === "pinch"} onCommit={p.onTransformSelection} onHint={p.onHint} />}
      <div className="hud-panel absolute bottom-2 right-2 flex flex-col p-0.5" onPointerDown={(e) => e.stopPropagation()}>
        <Button size="icon" variant="ghost" className="size-9" aria-label="Zoom in" onClick={() => { const el = wrapRef.current!; zoomAt(el.clientWidth / 2, el.clientHeight / 2, 1.5); }}><Plus /></Button>
        <Button size="icon" variant="ghost" className="size-9" aria-label="Zoom out" onClick={() => { const el = wrapRef.current!; zoomAt(el.clientWidth / 2, el.clientHeight / 2, 1 / 1.5); }}><Minus /></Button>
        <Button size="icon" variant="ghost" className="size-9" aria-label="Show whole map" onClick={fit}><Maximize /></Button>
      </div>
    </div>
  );
}

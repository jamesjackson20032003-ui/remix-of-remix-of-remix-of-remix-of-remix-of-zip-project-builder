import { useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Copy, FlipHorizontal, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { ColorPicker } from "@/components/ui/color-picker";
import {
  FLAG_H, FLAG_W, PATTERNS, SHAPE_EMBLEMS, contrastingSymbolColor, emblemPath, flagDataUrl, layerTransform, newLayer, newImageLayer, patternMarkup, safeColor,
  type FlagDesign, type FlagLayer,
} from "@/game/flagDesign";
import { EMBLEM_CREDIT, ICON_EMBLEMS } from "@/game/flagEmblems.data";
import { HISTORICAL_SYMBOLS } from "@/game/historicalSymbols.data";
import { FlagPalette } from "./FlagPalette";
import { FlagImageUpload } from "@/components/FlagImageUpload";
import { isFlagImage } from "@/game/flagImage";

const ALL_EMBLEMS = [...SHAPE_EMBLEMS, ...HISTORICAL_SYMBOLS, ...ICON_EMBLEMS];
const fold = (t: string) => t.toLowerCase();

/** Flag designer: base pattern + colours, then symbol layers you drag, resize, rotate, stretch, mirror and recolour. */
export function FlagCreator({ initial, onSave, onCancel, title, onMatchColor }: { onMatchColor?: ((hex: string) => void) | undefined; initial: FlagDesign; onSave: (d: FlagDesign) => void; onCancel: () => void; title: string }) {
  const [design, setDesign] = useState<FlagDesign>(() => structuredClone(initial));
  const [active, setActive] = useState<number | null>(initial.layers.length ? initial.layers.length - 1 : null);
  const [picker, setPicker] = useState(false);
  const [query, setQuery] = useState("");
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: number; dx: number; dy: number } | null>(null);
  const pattern = PATTERNS.find((p) => p.id === design.pattern) ?? PATTERNS[0];
  const layer = active !== null ? design.layers[active] : undefined;

  const setLayer = (i: number, patch: Partial<FlagLayer>) => setDesign((d) => ({ ...d, layers: d.layers.map((l, k) => (k === i ? { ...l, ...patch } : l)) }));
  const toFlag = (ev: React.PointerEvent) => {
    const r = svgRef.current?.getBoundingClientRect();
    if (!r) return { x: 0, y: 0 };
    return { x: ((ev.clientX - r.left) / r.width) * FLAG_W, y: ((ev.clientY - r.top) / r.height) * FLAG_H };
  };
  const matches = useMemo(() => ALL_EMBLEMS.filter(([id, label]) => !query || fold(label).includes(fold(query)) || id.includes(fold(query))), [query]);
  const flagColors = [...design.colors.slice(0, pattern.colors), ...design.layers.map((l) => l.color)];
  const patternThumbs = useMemo(() => PATTERNS.map((p) => ({ ...p, src: flagDataUrl({ pattern: p.id, colors: design.colors, layers: [] }) })), [design.colors]);

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-background/80 p-2 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" aria-labelledby="flag-title" className="hud-panel flex max-h-[96dvh] w-full max-w-3xl flex-col gap-3 overflow-y-auto p-3 sm:p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 id="flag-title" className="text-base font-semibold">{title}</h2>
          <Button size="icon" variant="ghost" aria-label="Close flag creator" onClick={onCancel}><X /></Button>
        </div>
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_260px]">
          <div className="flex flex-col gap-2">
            {onMatchColor && <FlagPalette src={flagDataUrl(design)} onColor={onMatchColor} />}
            <svg ref={svgRef} viewBox={`0 0 ${FLAG_W} ${FLAG_H}`} className="w-full touch-none select-none rounded border border-border shadow-sm"
              onPointerMove={(ev) => {
                const d = drag.current;
                if (!d) return;
                const p = toFlag(ev);
                setLayer(d.id, { x: Math.round(Math.max(0, Math.min(FLAG_W, p.x - d.dx))), y: Math.round(Math.max(0, Math.min(FLAG_H, p.y - d.dy))) });
              }}
              onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
              <g dangerouslySetInnerHTML={{ __html: patternMarkup(design.pattern, design.colors) }} />
              {design.layers.map((l, i) => (
                <g key={i} transform={layerTransform(l)} className="cursor-move"
                  onPointerDown={(ev) => {
                    ev.preventDefault(); ev.stopPropagation();
                    ev.currentTarget.ownerSVGElement?.setPointerCapture(ev.pointerId);
                    const p = toFlag(ev);
                    setActive(i); drag.current = { id: i, dx: p.x - l.x, dy: p.y - l.y };
                  }}>
                  {l.image ? (isFlagImage(l.image) && <image href={l.image} width={512} height={512} preserveAspectRatio="none" />) : <path d={emblemPath(l.emblem)} fill={safeColor(l.color)} />}
                </g>
              ))}
            </svg>
            <p className="text-[11px] text-muted-foreground">Drag a symbol to move it. Tap a symbol to edit it.</p>
            <div>
              <span className="text-xs font-medium">Pattern</span>
              <div className="mt-1 grid grid-cols-8 gap-1">
                {patternThumbs.map((p) => (
                  <button key={p.id} type="button" title={p.label} aria-label={`Pattern: ${p.label}`} aria-pressed={p.id === design.pattern}
                    onClick={() => setDesign((d) => ({ ...d, pattern: p.id }))}
                    className={`rounded border p-0.5 ${p.id === design.pattern ? "border-primary ring-1 ring-primary" : "border-border"}`}>
                    <img src={p.src} alt="" className="aspect-[3/2] w-full" />
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-medium">Colours</span>
              {Array.from({ length: pattern.colors }, (_, i) => (
                <div key={i} className="flex items-center gap-1 text-xs">{i + 1}
                  <ColorPicker label={`Pattern colour ${i + 1}`} value={safeColor(design.colors[i], "#888888")} inUse={flagColors} className="h-7 w-10"
                    onChange={(hex) => setDesign((d) => { const colors = [...d.colors]; colors[i] = hex; return { ...d, colors }; })} />
                </div>
              ))}
            </div>
          </div>

          <div className="flex min-w-0 flex-col gap-2">
            <FlagImageUpload onUpload={(image) => { setDesign((d) => ({ ...d, layers: [...d.layers, newImageLayer(image)] })); setActive(design.layers.length); }} />
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium">Symbols ({design.layers.length})</span>
              <Button size="sm" variant="outline" onClick={() => setPicker((v) => !v)}><Plus />Add symbol</Button>
            </div>
            {picker && (
              <div className="flex flex-col gap-1.5 rounded border border-border p-2">
                <input aria-label="Search symbols" placeholder={`Search ${ALL_EMBLEMS.length} symbols`} value={query} onChange={(ev) => setQuery(ev.target.value)}
                  className="rounded-md border border-border bg-background px-2 py-1 text-sm" />
                <div className="grid max-h-48 grid-cols-6 gap-1 overflow-y-auto">
                  {matches.map(([id, label, d]) => (
                    <button key={id} type="button" title={label} aria-label={`Add ${label}`} className="rounded border border-border p-1 hover:bg-accent"
                      onClick={() => {
                        setDesign((dz) => ({ ...dz, layers: [...dz.layers, newLayer(id, contrastingSymbolColor(dz))] }));
                        setActive(design.layers.length); setPicker(false);
                      }}>
                      <svg viewBox="0 0 512 512" className="aspect-square w-full fill-current"><path d={d} /></svg>
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="flex max-h-28 flex-col gap-1 overflow-y-auto">
              {design.layers.map((l, i) => (
                <button key={i} type="button" onClick={() => setActive(i)} aria-pressed={i === active}
                  className={`flex items-center gap-2 rounded border px-2 py-1 text-left text-xs ${i === active ? "border-primary bg-accent" : "border-border"}`}>
                  {l.image ? <img src={isFlagImage(l.image) ? l.image : undefined} alt="" className="size-4 shrink-0 object-contain" /> : <svg viewBox="0 0 512 512" className="size-4 shrink-0" style={{ fill: safeColor(l.color) }}><path d={emblemPath(l.emblem)} /></svg>}
                  {l.image ? "Uploaded image" : ALL_EMBLEMS.find(([id]) => id === l.emblem)?.[1] ?? l.emblem}
                </button>
              ))}
              {!design.layers.length && <p className="text-[11px] text-muted-foreground">No symbols yet — add a star, eagle, crown…</p>}
            </div>
            {layer && active !== null && (
              <div className="flex flex-col gap-2 rounded border border-border p-2">
                {!layer.image && <div className="flex items-center justify-between text-xs">Symbol colour
                  <ColorPicker label="Symbol colour" showHex value={safeColor(layer.color)} inUse={flagColors} className="h-7" onChange={(hex) => setLayer(active, { color: hex })} />
                </div>}
                <SliderRow label="Size" value={layer.size} min={8} max={240} onChange={(v) => setLayer(active, { size: v })} />
                <SliderRow label="Width" value={Math.round(layer.stretch * 100)} min={20} max={400} suffix="%" onChange={(v) => setLayer(active, { stretch: v / 100 })} />
                <SliderRow label="Rotation" value={layer.rotation} min={-180} max={180} suffix="°" onChange={(v) => setLayer(active, { rotation: v })} />
                <SliderRow label="Left ↔ right" value={layer.x} min={0} max={FLAG_W} onChange={(v) => setLayer(active, { x: v })} />
                <SliderRow label="Up ↕ down" value={layer.y} min={0} max={FLAG_H} onChange={(v) => setLayer(active, { y: v })} />
                <div className="flex flex-wrap gap-1">
                  <Button size="sm" variant="outline" aria-label="Mirror symbol" onClick={() => setLayer(active, { flip: !layer.flip })}><FlipHorizontal /></Button>
                  <Button size="sm" variant="outline" aria-label="Move symbol forward" disabled={active >= design.layers.length - 1} onClick={() => { setDesign((d) => { const ls = [...d.layers]; [ls[active], ls[active + 1]] = [ls[active + 1], ls[active]]; return { ...d, layers: ls }; }); setActive(active + 1); }}><ArrowUp /></Button>
                  <Button size="sm" variant="outline" aria-label="Move symbol back" disabled={active <= 0} onClick={() => { setDesign((d) => { const ls = [...d.layers]; [ls[active], ls[active - 1]] = [ls[active - 1], ls[active]]; return { ...d, layers: ls }; }); setActive(active - 1); }}><ArrowDown /></Button>
                  <Button size="sm" variant="outline" aria-label="Duplicate symbol" onClick={() => { setDesign((d) => ({ ...d, layers: [...d.layers, { ...layer, x: Math.min(FLAG_W, layer.x + 15), y: Math.min(FLAG_H, layer.y + 10) }] })); setActive(design.layers.length); }}><Copy /></Button>
                  <Button size="sm" variant="outline" aria-label="Centre symbol" onClick={() => setLayer(active, { x: FLAG_W / 2, y: FLAG_H / 2 })}>Centre</Button>
                  <Button size="sm" variant="destructive" aria-label="Delete symbol" onClick={() => { setDesign((d) => ({ ...d, layers: d.layers.filter((_, k) => k !== active) })); setActive(null); }}><Trash2 /></Button>
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onCancel}>Cancel</Button>
          <Button onClick={() => onSave(design)}>Use this flag</Button>
        </div>
        <p className="text-center text-[10px] text-muted-foreground">{EMBLEM_CREDIT}</p>
      </div>
    </div>
  );
}

function SliderRow({ label, value, min, max, suffix = "", onChange }: { label: string; value: number; min: number; max: number; suffix?: string; onChange: (v: number) => void }) {
  return (
    <label className="flex flex-col gap-1 text-xs">
      <span className="flex justify-between"><span>{label}</span><span className="tabular-nums text-muted-foreground">{Math.round(value)}{suffix}</span></span>
      <Slider aria-label={label} value={[value]} min={min} max={max} step={1} onValueChange={([v]) => onChange(v)} />
    </label>
  );
}

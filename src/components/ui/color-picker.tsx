import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Check } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { hexToHsv, hsvToHex, normalizeHex, prefersDarkInk, uniqueColors, type Hsv } from "@/lib/colorMath";

/** Heraldic tinctures first, then earthy period tones that read well on maps and flags. */
export const TINCTURES: [string, string][] = [
  ["Gules", "#b22234"], ["Azure", "#0b3d91"], ["Or", "#f2c200"], ["Argent", "#f4f4f0"], ["Vert", "#1e7b3a"], ["Purpure", "#6a2c70"],
  ["Sable", "#1b1b1b"], ["Tenné", "#c26a1d"], ["Sanguine", "#7a1f1f"], ["Murrey", "#8b2252"], ["Celeste", "#6cace4"], ["Terracotta", "#c4623a"],
  ["Sand", "#d9c08c"], ["Ochre", "#c58a2b"], ["Prussian", "#1f3a5f"], ["Olive", "#6b7d32"], ["Burgundy", "#6d1a36"], ["Slate", "#5a6872"],
];
const RECENT_KEY = "landgrab.recentColors";
const readRecent = (): string[] => { try { return uniqueColors(JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]"), 9); } catch { return []; } };
const pushRecent = (hex: string) => { try { localStorage.setItem(RECENT_KEY, JSON.stringify(uniqueColors([hex, ...readRecent()], 9))); } catch { /* storage off */ } };

interface ColorPickerProps {
  value: string;
  onChange: (hex: string) => void;
  /** Accessible name of the swatch button, e.g. "Country colour". */
  label: string;
  /** Colours already on this flag or map, offered for quick matching. */
  inUse?: readonly (string | undefined)[] | undefined;
  showHex?: boolean | undefined;
  className?: string | undefined;
}

/** Themed colour picker: swatch button opening tinctures, colours in use, a hue/shade field and a hex box — never the device's own colour dialog. */
export function ColorPicker({ value, onChange, label, inUse, showHex, className }: ColorPickerProps) {
  const hex = normalizeHex(value) ?? "#000000";
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={label} data-color={hex} title={`${label}: ${hex}`}
          className={cn("inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-border bg-background p-1 text-xs tabular-nums transition hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring", className)}>
          <span className="block h-full min-w-6 flex-1 rounded-sm border border-foreground/20" style={{ background: hex }} />
          {showHex && <span className="font-mono uppercase text-muted-foreground">{hex.slice(1)}</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" collisionPadding={8} className="z-[110] w-64 p-3" onOpenAutoFocus={(e) => e.preventDefault()}>
        <ColorPanel value={hex} onChange={onChange} inUse={inUse} label={label} />
      </PopoverContent>
    </Popover>
  );
}

function ColorPanel({ value, onChange, inUse, label }: { value: string; onChange: (hex: string) => void; inUse?: readonly (string | undefined)[] | undefined; label: string }) {
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(value) ?? { h: 0, s: 0, v: 0 });
  const [text, setText] = useState(value.slice(1));
  const [recent, setRecent] = useState<string[]>([]);
  const lastSent = useRef(value), pending = useRef<string | null>(null), raf = useRef(0);
  useEffect(() => setRecent(readRecent()), []);
  // Outside changes (undo, another control) move the picker; our own echoes don't, so hue survives greys.
  useEffect(() => {
    if (value !== lastSent.current && value !== hsvToHex(hsv)) { const n = hexToHsv(value); if (n) setHsv(n); }
    setText(value.slice(1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const flush = useCallback(() => {
    raf.current = 0;
    const p = pending.current; pending.current = null;
    if (p && p !== lastSent.current) { lastSent.current = p; onChange(p); }
  }, [onChange]);
  /** Dragging sends at most one change per frame so the map repaints smoothly. */
  const send = (next: Hsv, now = false) => {
    setHsv(next);
    pending.current = hsvToHex(next);
    if (now) { cancelAnimationFrame(raf.current); flush(); }
    else if (!raf.current) raf.current = requestAnimationFrame(flush);
  };
  const choose = (hex: string) => { const n = hexToHsv(hex); if (!n) return; send(n, true); pushRecent(hex); setRecent(readRecent()); };
  const settle = () => { flush(); pushRecent(hsvToHex(hsv)); setRecent(readRecent()); };

  const field = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    send({ h: hsv.h, s: clamp((e.clientX - r.left) / r.width), v: 1 - clamp((e.clientY - r.top) / r.height) });
  };
  const hueAt = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    send({ ...hsv, h: clamp((e.clientX - r.left) / r.width) * 360 });
  };
  const grab = (move: (e: PointerEvent<HTMLDivElement>) => void) => ({
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => { e.currentTarget.setPointerCapture?.(e.pointerId); move(e); },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => { if (e.currentTarget.hasPointerCapture?.(e.pointerId)) move(e); },
    onPointerUp: settle,
    onPointerCancel: settle,
  });
  const fieldKeys = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 0.1 : 0.02;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
    if (!d) return;
    e.preventDefault(); send({ h: hsv.h, s: clamp(hsv.s + d[0]), v: clamp(hsv.v + d[1]) }, true);
  };
  const hueKeys = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 15 : 3;
    const d = e.key === "ArrowLeft" || e.key === "ArrowDown" ? -step : e.key === "ArrowRight" || e.key === "ArrowUp" ? step : 0;
    if (!d) return;
    e.preventDefault(); send({ ...hsv, h: (hsv.h + d + 360) % 360 }, true);
  };
  const typed = normalizeHex(text);
  const used = uniqueColors(inUse ?? [], 12).filter((c) => c !== value);
  const current = hsvToHex(hsv);

  return (
    <div className="flex flex-col gap-2.5 text-xs">
      <div role="slider" tabIndex={0} aria-label={`${label}: shade`} aria-valuetext={`saturation ${Math.round(hsv.s * 100)}%, brightness ${Math.round(hsv.v * 100)}%`}
        aria-valuenow={Math.round(hsv.v * 100)} aria-valuemin={0} aria-valuemax={100} onKeyDown={fieldKeys} {...grab(field)}
        className="relative h-32 w-full cursor-crosshair touch-none select-none rounded-md border border-border focus-visible:outline-2 focus-visible:outline-ring"
        style={{ background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent), ${hsvToHex({ h: hsv.h, s: 1, v: 1 })}` }}>
        <span className="pointer-events-none absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background shadow-[0_0_0_1px_var(--color-foreground)]"
          style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: current }} />
      </div>
      <div role="slider" tabIndex={0} aria-label={`${label}: hue`} aria-valuenow={Math.round(hsv.h)} aria-valuemin={0} aria-valuemax={360}
        onKeyDown={hueKeys} {...grab(hueAt)}
        className="relative h-4 w-full cursor-pointer touch-none select-none rounded-full border border-border focus-visible:outline-2 focus-visible:outline-ring"
        style={{ background: "linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)" }}>
        <span className="pointer-events-none absolute top-1/2 h-5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-sm border-2 border-background shadow-[0_0_0_1px_var(--color-foreground)]"
          style={{ left: `${(hsv.h / 360) * 100}%`, background: hsvToHex({ h: hsv.h, s: 1, v: 1 }) }} />
      </div>
      <div className="flex items-center gap-2">
        <span className="size-8 shrink-0 rounded-md border border-border" style={{ background: current }} />
        <label className="flex min-w-0 flex-1 items-center rounded-md border border-border bg-background px-2 focus-within:outline-2 focus-within:outline-ring">
          <span className="text-muted-foreground">#</span>
          <input aria-label={`${label}: hex code`} value={text} maxLength={7} spellCheck={false} aria-invalid={!typed}
            onChange={(e) => { const t = e.target.value.replace(/^#/, ""); setText(t); const n = normalizeHex(t); if (n && t.length === 6) choose(n); }}
            onBlur={() => { if (typed) choose(typed); else setText(value.slice(1)); }}
            onKeyDown={(e) => { if (e.key === "Enter" && typed) choose(typed); }}
            className={cn("h-8 min-w-0 flex-1 bg-transparent px-1 font-mono uppercase outline-none", !typed && "text-destructive")} />
        </label>
      </div>
      <SwatchRow title="Tinctures" colors={TINCTURES.map(([n, c]) => [c, n])} value={value} onPick={choose} />
      {!!used.length && <SwatchRow title="In use" colors={used.map((c) => [c, c])} value={value} onPick={choose} />}
      {!!recent.length && <SwatchRow title="Recent" colors={recent.map((c) => [c, c])} value={value} onPick={choose} />}
    </div>
  );
}

function SwatchRow({ title, colors, value, onPick }: { title: string; colors: [string, string][]; value: string; onPick: (hex: string) => void }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{title}</span>
      <div className="grid grid-cols-9 gap-1">
        {colors.map(([c, name]) => (
          <button key={c} type="button" title={name === c ? c : `${name} ${c}`} aria-label={`${name === c ? "Colour" : name} ${c}`} aria-pressed={c === value} onClick={() => onPick(c)}
            className="flex aspect-square items-center justify-center rounded-sm border border-foreground/20 transition hover:scale-110 focus-visible:outline-2 focus-visible:outline-ring"
            style={{ background: c }}>
            {c === value && <Check className={cn("size-3", prefersDarkInk(c) ? "text-foreground" : "text-background")} strokeWidth={3} />}
          </button>
        ))}
      </div>
    </div>
  );
}

const clamp = (x: number) => Math.max(0, Math.min(1, x));

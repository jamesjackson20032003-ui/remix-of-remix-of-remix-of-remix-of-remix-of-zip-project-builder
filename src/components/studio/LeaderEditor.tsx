import { useState } from "react";
import { ChevronDown, Crown, Plus, RotateCcw, Star, Swords, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { MAX_CUSTOM_MARSHALS, SIZE_MAX, SIZE_MIN, TRAIT_IDS, TRAITS, type CountryLeaders, type LeaderTrait, type MarshalDef, type RulerDef } from "@/game/leaderTraits";
import { STIRNER } from "@/game/leaders";
import { STIRNER_PORTRAIT } from "@/game/portraits";

const inputCls = "min-w-0 flex-1 rounded-md border border-border bg-background px-2 py-1 text-sm";

/** Drops empty fields so a blank editor means "automatic" again. */
function tidy(l: CountryLeaders): CountryLeaders | undefined {
  const out: CountryLeaders = {};
  const r = l.ruler;
  if (r && (r.name || r.title || r.traits?.length || (r.size !== undefined && r.size !== 1))) out.ruler = r;
  if (l.marshals?.length) out.marshals = l.marshals;
  return out.ruler || out.marshals ? out : undefined;
}

function TraitChips({ value, onChange, label }: { value: readonly LeaderTrait[] | undefined; onChange: (next: LeaderTrait[] | undefined) => void; label: string }) {
  const on = new Set(value ?? []);
  return <div role="group" aria-label={label} className="flex flex-wrap gap-1">
    {TRAIT_IDS.map((t) => {
      const active = on.has(t);
      return <button key={t} type="button" aria-pressed={active} title={TRAITS[t].blurb}
        onClick={() => { const next = new Set(on); if (active) next.delete(t); else next.add(t); onChange(next.size ? TRAIT_IDS.filter((x) => next.has(x)) : undefined); }}
        className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${active ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:text-foreground"}`}>
        {TRAITS[t].label}
      </button>;
    })}
  </div>;
}

function SizeSlider({ value, onChange, label }: { value: number | undefined; onChange: (v: number) => void; label: string }) {
  const v = value ?? 1;
  return <label className="flex flex-col gap-1 text-xs"><span className="flex justify-between">{label}<span className="tabular-nums text-muted-foreground">×{v.toFixed(2).replace(/0$/, "")}</span></span>
    <Slider aria-label={label} value={[Math.round(v * 100)]} min={SIZE_MIN * 100} max={SIZE_MAX * 100} step={10} onValueChange={([x]) => onChange((x ?? 100) / 100)} />
  </label>;
}

function StarPicker({ value, onChange, name }: { value: number; onChange: (n: number) => void; name: string }) {
  return <div role="radiogroup" aria-label={`Stars for ${name}`} className="flex">
    {[1, 2, 3].map((k) => <button key={k} type="button" role="radio" aria-checked={value === k} aria-label={`${k} star${k > 1 ? "s" : ""}`} onClick={() => onChange(k)} className="p-0.5">
      <Star className={`size-4 ${k <= value ? "fill-primary text-primary" : "text-muted-foreground/50"}`} />
    </button>)}
  </div>;
}

/**
 * Map Studio controls for a country's ruler and generals. `onLive` is for typing and sliders
 * (no undo step per keystroke), `onCommit` for adds, removals and toggles.
 */
export function LeaderEditor({ leaders, stirnerIn, onLive, onCommit, rulerOnly = false, heading = "Leaders & generals", rulerLabel = "Ruler" }: {
  /** Alliances: only a supreme leader, no generals. */
  rulerOnly?: boolean;
  heading?: string;
  rulerLabel?: string;
  leaders: CountryLeaders | undefined;
  /** Name of the country that already has Max Stirner on its staff, if any (he is one of a kind). */
  stirnerIn: string | null;
  onLive: (next: CountryLeaders | undefined) => void;
  onCommit: (next: CountryLeaders | undefined) => void;
}) {
  const [open, setOpen] = useState(false);
  const ruler: RulerDef = leaders?.ruler ?? {};
  const marshals: MarshalDef[] = leaders?.marshals ?? [];
  const withRuler = (patch: Partial<RulerDef>) => tidy({ ...leaders, ruler: { ...ruler, ...patch } });
  const withMarshal = (i: number, patch: Partial<MarshalDef>) => tidy({ ...leaders, marshals: marshals.map((m, k) => (k === i ? { ...m, ...patch } : m)) });
  const withMarshals = (list: MarshalDef[]) => tidy({ ...leaders, marshals: list });
  const summary = !leaders ? "Automatic" : [ruler.name || ruler.traits?.length || ruler.size ? "custom ruler" : "", marshals.length ? `${marshals.length} marshal${marshals.length > 1 ? "s" : ""}` : ""].filter(Boolean).join(" · ") || "Automatic";

  return <Collapsible open={open} onOpenChange={setOpen} className="rounded-md border border-border">
    <CollapsibleTrigger className="flex w-full items-center gap-2 px-2 py-1.5 text-left text-xs font-medium hover:bg-accent">
      <Crown className="size-3.5 text-primary" /><span className="flex-1">{heading}</span>
      <span className="truncate text-[11px] font-normal text-muted-foreground">{summary}</span>
      <ChevronDown className={`size-3.5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
    </CollapsibleTrigger>
    <CollapsibleContent className="flex flex-col gap-3 border-t border-border p-2">
      <section aria-label="Ruler" className="flex flex-col gap-1.5">
        <div className="flex items-center gap-1.5 text-xs font-semibold"><Crown className="size-3.5" />{rulerLabel}</div>
        <div className="flex gap-1">
          <input aria-label="Ruler title" placeholder="Title (auto)" value={ruler.title ?? ""} maxLength={30} onChange={(e) => onLive(withRuler({ title: e.target.value || undefined }))} className={`${inputCls} max-w-[38%]`} />
          <input aria-label="Ruler name" placeholder="Name (historical)" value={ruler.name ?? ""} maxLength={40} onChange={(e) => onLive(withRuler({ name: e.target.value || undefined }))} className={inputCls} />
        </div>
        <TraitChips label="Ruler traits" value={ruler.traits} onChange={(traits) => onCommit(withRuler({ traits }))} />
        <SizeSlider label="Royal Guard size" value={ruler.size} onChange={(size) => onLive(withRuler({ size: size === 1 ? undefined : size }))} />
      </section>

      {!rulerOnly && <section aria-label="Generals" className="flex flex-col gap-1.5">
        <div className="flex items-center gap-1.5 text-xs font-semibold"><Swords className="size-3.5" />Generals ({marshals.length}/{MAX_CUSTOM_MARSHALS})</div>
        {!marshals.length && <p className="text-[11px] text-muted-foreground">None set — the country gets automatic historical generals as it grows.</p>}
        {marshals.map((m, i) => <article key={i} aria-label={`General ${m.name || i + 1}`} className="flex flex-col gap-1.5 rounded-md border border-border p-1.5">
          <div className="flex items-center gap-1">
            {m.stirner && <img src={STIRNER_PORTRAIT} alt="Portrait of Max Stirner" width={28} height={28} className="size-7 shrink-0 rounded-full border border-primary object-cover object-top" />}
            {m.stirner ? <span className="min-w-0 flex-1 truncate text-sm font-medium">{m.name}</span>
              : <input aria-label={`General ${i + 1} name`} placeholder="General name" value={m.name} maxLength={40} onChange={(e) => onLive(withMarshal(i, { name: e.target.value }))} className={inputCls} />}
            {m.stirner ? <span className="flex" aria-label={`${m.stars} of 3 stars`}>{[1, 2, 3].map((k) => <Star key={k} className={`size-4 ${k <= m.stars ? "fill-primary text-primary" : "text-muted-foreground/50"}`} />)}</span>
              : <StarPicker name={m.name || `general ${i + 1}`} value={m.stars} onChange={(stars) => onCommit(withMarshal(i, { stars }))} />}
            <Button size="icon" variant="ghost" className="size-7 shrink-0" aria-label={`Remove ${m.name || `general ${i + 1}`}`} onClick={() => onCommit(withMarshals(marshals.filter((_, k) => k !== i)))}><Trash2 className="size-3.5" /></Button>
          </div>
          {m.stirner ? <p className="text-[11px] text-muted-foreground">{STIRNER.traits.map((t) => TRAITS[t].label).join(" · ")} — breaks free and wanders for hire when his corps is broken.</p>
            : <TraitChips label={`Traits for ${m.name || `general ${i + 1}`}`} value={m.traits} onChange={(traits) => onCommit(withMarshal(i, { traits }))} />}
          <SizeSlider label="Corps size" value={m.size} onChange={(size) => onLive(withMarshal(i, { size: size === 1 ? undefined : size }))} />
        </article>)}
        <div className="grid grid-cols-2 gap-1">
          <Button size="sm" variant="outline" disabled={marshals.length >= MAX_CUSTOM_MARSHALS} onClick={() => onCommit(withMarshals([...marshals, { name: `General ${marshals.length + 1}`, stars: 1 }]))}><Plus />Add general</Button>
          <Button size="sm" variant="outline" disabled={marshals.length >= MAX_CUSTOM_MARSHALS || stirnerIn !== null}
            title={stirnerIn ? `Max Stirner already serves ${stirnerIn}` : "Place Max Stirner on this country's staff"}
            onClick={() => onCommit(withMarshals([...marshals, { name: STIRNER.name, stars: STIRNER.stars, traits: [...STIRNER.traits], stirner: true }]))}>
            <img src={STIRNER_PORTRAIT} alt="" width={16} height={16} className="size-4 rounded-full object-cover object-top" />Max Stirner
          </Button>
        </div>
        {stirnerIn && !marshals.some((m) => m.stirner) && <p className="text-[11px] text-muted-foreground">Max Stirner already serves {stirnerIn}.</p>}
      </section>}

      <Button size="sm" variant="ghost" disabled={!leaders} onClick={() => onCommit(undefined)}><RotateCcw />Back to automatic</Button>
    </CollapsibleContent>
  </Collapsible>;
}

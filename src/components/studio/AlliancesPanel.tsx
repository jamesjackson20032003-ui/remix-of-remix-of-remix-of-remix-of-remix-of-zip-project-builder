import { useState } from "react";
import { Flag, Handshake, Palette, Plus, Shield, Swords, Trash2, Wand2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { ColorPicker } from "@/components/ui/color-picker";
import { FlagImage } from "@/components/CountryFlag";
import { LeaderEditor } from "./LeaderEditor";
import type { CustomMapData } from "@/game/customMap";
import {
  LAND_POLICIES, RELATION_LABELS, addAlliance, allianceLeader, allianceOf, relationOf, removeAlliance, setMember, setRelation,
  type CustomAlliance, type LandPolicy, type RelationKind,
} from "@/game/customDiplomacy";

const inputCls = "min-w-0 flex-1 rounded-md border border-border bg-background px-2 py-1 text-sm";
const swatch = (color: string) => <span className="size-3 shrink-0 rounded-sm border border-foreground/20" style={{ background: color }} />;

/** Map Studio tab: alliances that play as one state (name, colour, flag, supreme leader, land policy) and starting relations. */
export function AlliancesPanel({ map, counts, mutate, live, onFlag, flagSources, confirm, onHint }: {
  map: CustomMapData;
  counts: number[];
  /** Undoable change. */
  mutate: (fn: (m: CustomMapData) => void) => void;
  /** Typing / dragging: no undo step per keystroke. */
  live: (fn: (m: CustomMapData) => void) => void;
  onFlag: (alliance: number, mode: "pick" | "design") => void;
  flagSources: (a: CustomAlliance) => string[];
  confirm: (o: { title: string; description: string; confirmLabel: string; destructive?: boolean }) => Promise<boolean>;
  onHint: (msg: string) => void;
}) {
  const [sel, setSel] = useState<number | null>(map.alliances?.length ? 0 : null);
  const [relA, setRelA] = useState(-1), [relB, setRelB] = useState(-1);
  const alliances = map.alliances ?? [];
  const a = sel !== null ? alliances[sel] : undefined;
  const nameOf = (i: number) => map.countries[i]?.name ?? "?";
  const independents = map.countries.flatMap((c, i) => (c.colonyOf === undefined ? [i] : []));
  const run = (fn: (m: CustomMapData) => string | null | void) => { let err: string | null | void = null; mutate((m) => { err = fn(m); }); if (err) onHint(err); };

  const relationChoices = [{ value: -1, label: "Choose a country" }, ...independents.map((i) => ({ value: i, label: nameOf(i), icon: swatch(map.countries[i]!.color) }))];
  const sameAlliance = relA >= 0 && relB >= 0 && allianceOf(map, relA) >= 0 && allianceOf(map, relA) === allianceOf(map, relB);
  const current = relA >= 0 && relB >= 0 ? relationOf(map, relA, relB)?.kind : undefined;

  return <div className="flex flex-col gap-3">
    <section aria-label="Alliances" className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <h3 className="flex-1 text-sm font-semibold">Alliances</h3>
        <Button size="sm" onClick={() => { let idx = -1; mutate((m) => { idx = addAlliance(m); }); setSel(idx); }}><Plus />New alliance</Button>
      </div>
      {!alliances.length && <p className="text-xs text-muted-foreground">An alliance plays like one country: members never fight each other, share a name, colour and flag in “Alliances as one state”, and follow one land rule.</p>}
      <ul className="flex flex-col gap-0.5">
        {alliances.map((x, i) => <li key={i}>
          <button type="button" aria-pressed={i === sel} onClick={() => setSel(i)}
            className={`flex w-full items-center gap-2 rounded px-1.5 py-1 text-left text-sm hover:bg-accent ${i === sel ? "bg-accent ring-1 ring-primary" : ""}`}>
            {swatch(x.color)}<span className="min-w-0 flex-1 truncate">{x.name}</span>
            <span className="text-[11px] text-muted-foreground">{x.members.length} members</span>
          </button>
        </li>)}
      </ul>

      {a && sel !== null && <section aria-label="Selected alliance" className="flex flex-col gap-2 rounded-md border border-border p-2">
        <div className="flex items-center gap-2">
          <FlagImage key={flagSources(a).join("|")} sources={flagSources(a)} alt={`${a.name} flag`} className="h-9 w-14 shrink-0 rounded-sm border border-border object-cover" />
          <input aria-label="Alliance name" value={a.name} maxLength={60} onChange={(e) => live((m) => { m.alliances![sel]!.name = e.target.value; })} className={`${inputCls} font-medium`} />
          <ColorPicker label="Alliance colour" value={a.color} onChange={(hex) => live((m) => { m.alliances![sel]!.color = hex; })} inUse={alliances.map((x) => x.color)} className="w-10" />
        </div>
        <div className="grid grid-cols-3 gap-1">
          <Button size="sm" variant="outline" onClick={() => onFlag(sel, "pick")}><Flag />Choose</Button>
          <Button size="sm" variant="outline" onClick={() => onFlag(sel, "design")}><Palette />Design</Button>
          <Button size="sm" variant="ghost" disabled={!a.flagPick && !a.flagDesign} onClick={() => mutate((m) => { const x = m.alliances![sel]!; delete x.flagPick; delete x.flagDesign; })}><Wand2 />Auto</Button>
        </div>

        <div className="flex flex-col gap-1 text-xs">Leading country
          <ChoiceSelect label="Leading country" value={a.members.includes(a.leader) ? a.leader : -1}
            onChange={(v) => mutate((m) => { m.alliances![sel]!.leader = v; })}
            options={[{ value: -1, label: a.members.length ? `Strongest member (now ${nameOf(allianceLeader(a, counts))})` : "Strongest member" },
              ...a.members.map((i) => ({ value: i, label: nameOf(i), icon: swatch(map.countries[i]!.color) }))]} />
        </div>

        <LeaderEditor rulerOnly heading="Supreme leader" rulerLabel="Supreme leader" stirnerIn={null}
          leaders={a.ruler ? { ruler: a.ruler } : undefined}
          onLive={(next) => live((m) => { m.alliances![sel]!.ruler = next?.ruler; })}
          onCommit={(next) => mutate((m) => { m.alliances![sel]!.ruler = next?.ruler; })} />
        {a.ruler && <p className="text-[11px] text-muted-foreground">The supreme leader rules the leading country during play.</p>}

        <div className="flex flex-col gap-1 text-xs">Captured land
          <ChoiceSelect label="Who gets captured land" value={a.land} onChange={(v: LandPolicy) => mutate((m) => { m.alliances![sel]!.land = v; })}
            options={LAND_POLICIES.map((p) => ({ value: p.id, label: p.label }))} />
          <span className="text-[11px] text-muted-foreground">{LAND_POLICIES.find((p) => p.id === a.land)?.blurb}</span>
        </div>
        {a.land === "leader" && <div className="flex flex-col gap-1 text-xs">Land goes to
          <ChoiceSelect label="Land goes to" value={a.landTo !== undefined && a.members.includes(a.landTo) ? a.landTo : -1}
            onChange={(v) => mutate((m) => { m.alliances![sel]!.landTo = v >= 0 ? v : undefined; })}
            options={[{ value: -1, label: "The leading country" }, ...a.members.map((i) => ({ value: i, label: nameOf(i), icon: swatch(map.countries[i]!.color) }))]} />
        </div>}

        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-xs">Members</legend>
          {!independents.length && <p className="text-[11px] text-muted-foreground">Add countries first.</p>}
          <div className="flex max-h-56 flex-col gap-0.5 overflow-y-auto">
            {independents.map((i) => {
              const c = map.countries[i]!, other = allianceOf(map, i), on = a.members.includes(i);
              return <label key={i} className="flex items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-accent">
                <input type="checkbox" checked={on} onChange={(e) => run((m) => setMember(m, sel, i, e.target.checked))} />
                {swatch(c.color)}<span className="min-w-0 flex-1 truncate">{c.name}</span>
                {!on && other >= 0 && <span className="truncate text-[11px] text-muted-foreground">in {alliances[other]?.name}</span>}
                {!counts[i] && <span className="text-[11px] text-muted-foreground">no land</span>}
              </label>;
            })}
          </div>
          <p className="text-[11px] text-muted-foreground">Colonies join with the country they belong to. Joining moves a country out of any other alliance.</p>
        </fieldset>
        <Button size="sm" variant="outline" className="text-destructive" onClick={async () => {
          if (!(await confirm({ title: `Delete ${a.name}?`, description: "Its members become independent. You can undo this.", confirmLabel: "Delete alliance", destructive: true }))) return;
          mutate((m) => removeAlliance(m, sel)); setSel(null);
        }}><Trash2 />Delete alliance</Button>
      </section>}
    </section>

    <section aria-label="Starting relations" className="flex flex-col gap-2 border-t border-border pt-3">
      <h3 className="text-sm font-semibold">Starting relations</h3>
      <div className="grid grid-cols-2 gap-1">
        <ChoiceSelect label="First country" value={relA} onChange={setRelA} options={relationChoices} />
        <ChoiceSelect label="Second country" value={relB} onChange={setRelB} options={relationChoices} />
      </div>
      {sameAlliance ? <p className="text-[11px] text-muted-foreground">These two are in the same alliance, so they are already allies.</p>
        : <div className="grid grid-cols-3 gap-1">
          {(["nap", "defensive", "war"] as RelationKind[]).map((k) => {
            const Icon = k === "war" ? Swords : k === "nap" ? Handshake : Shield;
            return <Button key={k} size="sm" variant={current === k ? "default" : "outline"} disabled={relA < 0 || relB < 0 || relA === relB}
              aria-pressed={current === k} onClick={() => run((m) => setRelation(m, relA, relB, current === k ? null : k))}>
              <Icon />{k === "nap" ? "NAP" : k === "defensive" ? "Defend" : "War"}
            </Button>;
          })}
        </div>}
      <ul className="flex flex-col gap-0.5">
        {(map.relations ?? []).map((r, k) => <li key={k} className="flex items-center gap-1.5 rounded px-1 py-0.5 text-xs">
          {swatch(map.countries[r.a]?.color ?? "#888")}<span className="truncate">{nameOf(r.a)}</span>
          <span className="text-muted-foreground">·</span>
          {swatch(map.countries[r.b]?.color ?? "#888")}<span className="min-w-0 flex-1 truncate">{nameOf(r.b)}</span>
          <span className={r.kind === "war" ? "text-destructive" : "text-muted-foreground"}>{RELATION_LABELS[r.kind]}</span>
          <Button size="icon" variant="ghost" className="size-6 shrink-0" aria-label={`Remove relation between ${nameOf(r.a)} and ${nameOf(r.b)}`}
            onClick={() => run((m) => setRelation(m, r.a, r.b, null))}><X className="size-3" /></Button>
        </li>)}
      </ul>
      {!(map.relations ?? []).length && <p className="text-[11px] text-muted-foreground">Everyone starts at peace with no pacts. Wars set here begin when play starts.</p>}
    </section>
  </div>;
}

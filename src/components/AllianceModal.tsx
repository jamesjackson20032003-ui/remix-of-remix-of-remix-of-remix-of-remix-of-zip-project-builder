import { formatPopulation, formatTroops } from "@/game/demographics";
import { CountryFlag } from "./CountryFlag";
import { countryFlag } from "@/game/flags";
import { Crown, ShieldCheck } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";
import { factionOf } from "@/game/factions";
import type { GameState } from "@/game/state";

/** Troops counting armies in the field and at sea, as the country dialog shows them. */
export function totalTroops(game: GameState, id: number): number {
  const e = game.empires[id];
  if (!e) return 0;
  return e.troops + game.offensives.filter((o) => o.from === id).reduce((n, o) => n + Math.max(0, o.troops), 0) + game.fleets.filter((f) => f.empire === id).reduce((n, f) => n + Math.max(0, f.troops), 0);
}
const power = (game: GameState, id: number) => totalTroops(game, id) + (game.empires[id]?.cells ?? 0) * 2;

/** Total-alliance members, strongest first; null when the country has no total alliance. */
export function allianceSummary(game: GameState, id: number) {
  const f = factionOf(game, id);
  if (!f) return null;
  const members = [...f.members].filter((m) => game.empires[m]?.alive).sort((a, b) => power(game, b) - power(game, a));
  const sum = (fn: (m: number) => number) => members.reduce((n, m) => n + fn(m), 0);
  return {
    name: f.name, members, strongest: members[0] ?? f.leader,
    troops: sum((m) => totalTroops(game, m)),
    cells: sum((m) => game.empires[m]!.cells),
    population: sum((m) => game.empires[m]!.population ?? 0),
    military: sum((m) => game.empires[m]!.militaryCasualties ?? 0),
    civilian: sum((m) => game.empires[m]!.civilianLosses ?? 0),
    kills: sum((m) => game.empires[m]!.killsInflicted ?? 0),
  };
}

/** Small clickable banner naming a country's total alliance, flagged with its strongest member. */
export function AllianceBadge({ game, id, prefix, onOpen }: { game: GameState; id: number; prefix?: string; onOpen: () => void }) {
  const a = allianceSummary(game, id);
  const lead = a ? game.empires[a.strongest] : undefined;
  if (!a || !lead) return null;
  return <button type="button" onClick={onOpen} aria-label={`Open ${a.name} details`} className="flex w-full items-center gap-2 rounded-md border border-primary/40 bg-primary/10 p-2 text-left text-sm hover:bg-primary/20">
    <CountryFlag flag={countryFlag(game, lead)} empire={lead} />
    <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{prefix}{a.name}</span><span className="text-xs text-muted-foreground">{a.members.length} members · tap for details</span></span>
    <ShieldCheck className="size-4 shrink-0 text-primary" />
  </button>;
}

export function AllianceModal({ game, id, onClose }: { game: GameState; id: number; onClose: () => void }) {
  const a = allianceSummary(game, id);
  const lead = a ? game.empires[a.strongest] : undefined;
  if (!a || !lead) return null;
  const share = (c: number) => `${(c / Math.max(1, game.t.landCount) * 100).toFixed(1)}%`;
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="game-root max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-sm overflow-y-auto rounded-lg p-5">
      <DialogHeader className="text-left">
        <div className="mb-2 flex items-center gap-2 text-xs uppercase text-muted-foreground"><ShieldCheck className="size-4" />Alliance</div>
        <div className="flex items-center gap-3"><CountryFlag flag={countryFlag(game, lead)} empire={lead} large /><DialogTitle className="pr-5 text-xl leading-tight break-words">{a.name}</DialogTitle></div>
        <DialogDescription>{a.members.length} countries in a total alliance · strongest: {lead.name}</DialogDescription>
      </DialogHeader>
      <dl className="grid grid-cols-2 gap-4 border-y border-border py-3 text-sm">
        <div><dt className="text-xs text-muted-foreground">Total troops</dt><dd className="mt-1 font-semibold tabular-nums">{formatTroops(a.troops)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Land share</dt><dd className="mt-1 font-semibold tabular-nums">{share(a.cells)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Population</dt><dd className="mt-1 font-semibold tabular-nums">{formatPopulation(a.population)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Military deaths</dt><dd className="mt-1 tabular-nums">{formatTroops(a.military)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Civilian deaths</dt><dd className="mt-1 tabular-nums">{formatPopulation(a.civilian)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Enemy losses</dt><dd className="mt-1 tabular-nums">{formatTroops(a.kills)}</dd></div>
      </dl>
      <section aria-label="Members" className="text-sm">
        <h3 className="mb-1.5 text-xs text-muted-foreground">Members</h3>
        <ul className="flex flex-col gap-1.5">
          {a.members.map((m, i) => { const e = game.empires[m]!; return <li key={m} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md border border-border bg-muted/40 px-2 py-1.5">
            <span className="flex min-w-0 items-center gap-2"><CountryFlag flag={countryFlag(game, e)} empire={e} /><span className="truncate font-medium">{e.name}</span>{i === 0 && <Crown className="size-3.5 shrink-0 text-primary" aria-label="Strongest member" />}</span>
            <span className="text-xs tabular-nums text-muted-foreground">{formatTroops(totalTroops(game, m))} · {share(e.cells)}</span>
          </li>; })}
        </ul>
      </section>
    </DialogContent>
  </Dialog>;
}

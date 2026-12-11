import { formatTroops } from "@/game/demographics";
import { useEffect, useState } from "react";
import { Crown, MapPin, Shield, Star, Swords } from "lucide-react";
import { CountryFlag } from "./CountryFlag";
import { countryFlag } from "@/game/flags";
import { Button } from "./ui/button";
import { AllianceBadge, AllianceModal } from "./AllianceModal";
import { Switch } from "./ui/switch";
import { Progress } from "./ui/progress";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";
import { citiesOf, cityName, enemiesOf, inPosition, LEADERS, marchSpeed, legionRatio, legionTarget, marshalBonus, nextStarXp, orderRuler, orderRulerToFront, setMarshalAuto, setMarshalFront, type Legion, type Marshal, type Ruler } from "@/game/leaders";
import type { Action } from "@/multiplayer/rules";
import type { GameState } from "@/game/state";
import { TRAITS, type LeaderTrait } from "@/game/leaderTraits";
import { STIRNER_PORTRAIT } from "@/game/portraits";

const pct = (v: number) => `+${Math.round(v * 100)}%`;
const troops = formatTroops;
let speed = 1;
const days = (path: number[], step: number) => Math.max(1, Math.ceil(Math.max(0, path.length - step) / speed));

function rulerStatus(game: GameState, r: Ruler, me: number): string {
  if (r.status === "exiled") return "In exile — no city left to hold court in";
  if (r.status === "resident") return `Holds court in ${cityName(game, r.city)}`;
  if (r.status === "campaigning") {
    const foe = game.empires[r.front]?.name ?? "the enemy";
    if (inPosition(game, me, r.front, r.cell)) return `Leading the Royal Guard on the ${foe} front`;
    return `Marching to the ${foe} front · about ${days(r.path, r.step)} days`;
  }
  return `${r.status === "fleeing" ? "Falling back" : "Marching"} to ${cityName(game, r.dest)} · about ${days(r.path, r.step)} days`;
}

function marshalStatus(game: GameState, m: Marshal): string {
  if (m.cell < 0) return "Waiting for a city to muster a corps";
  if (m.front >= 0) {
    const foe = game.empires[m.front]?.name ?? "the enemy";
    if (inPosition(game, m.empire, m.front, m.cell)) return `In position on the ${foe} front`;
    return `Marching to the ${foe} front · about ${days(m.path, m.step)} days`;
  }
  if (m.step < m.path.length) return `In reserve, marching to ${cityName(game, m.goal)} · about ${days(m.path, m.step)} days`;
  return `In reserve at ${cityName(game, m.cell)}`;
}

function Stars({ n }: { n: number }) {
  return <span className="flex items-center gap-0.5" aria-label={`${n} of 3 stars`}>
    {[1, 2, 3].map((k) => <Star key={k} className={`size-3.5 ${k <= n ? "fill-primary text-primary" : "text-muted-foreground/50"}`} />)}
  </span>;
}

function Traits({ traits }: { traits: readonly LeaderTrait[] | undefined }) {
  if (!traits?.length) return null;
  return <ul className="mt-2 flex flex-wrap gap-1" aria-label="Traits">
    {traits.map((t) => <li key={t} title={TRAITS[t].blurb} className="rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">{TRAITS[t].label}</li>)}
  </ul>;
}

function LegionBar({ game, empire, m, legion, label, size }: { game: GameState; empire: number; m: Marshal | null; legion: Legion; label: string; size?: number | undefined }) {
  const full = legionTarget(game, empire, m ? { kind: "marshal", stars: m.stars, size: m.size } : { kind: "ruler", size });
  const ratio = legionRatio(game, empire, m, legion);
  const fighting = legion.engaged >= 0 && game.tick - legion.engaged <= 2;
  return <div className="mt-2">
    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <Shield className="size-3.5" /><span className="flex-1">{label}</span>
      <span className="tabular-nums">{troops(legion.strength)} / {troops(full)}</span>
      {fighting && <span className="font-medium text-destructive">fighting</span>}
    </div>
    <Progress value={ratio * 100} className="mt-1 h-1.5" aria-label={`${label} strength`} />
  </div>;
}

/** Court & Command: the player's ruler with the Royal Guard and their generals with their corps. */
export function LeadersPanel({ game, me = 0, act, onClose, onResult }: { game: GameState; me?: number; act?: (action: Action) => string; onClose: () => void; onResult: (text: string) => void }) {
  const [, refresh] = useState(0);
  const [feedback, setFeedback] = useState("");
  const [allianceOpen, setAllianceOpen] = useState(false);
  // The simulation keeps running while the dialog is open: re-read marches and battles.
  useEffect(() => {
    const timer = window.setInterval(() => refresh((n) => n + 1), 500);
    return () => window.clearInterval(timer);
  }, []);
  speed = marchSpeed(game);
  const country = game.empires[me];
  const L = game.leaders;
  const ruler = L?.rulers[me] ?? null;
  const result = (text: string) => { setFeedback(text); onResult(text); refresh((n) => n + 1); };
  const marshals = L?.marshals.filter((m) => m.empire === me) ?? [];
  const enemies = enemiesOf(game, me);
  const cities = citiesOf(game, me);

  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="game-root max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-md overflow-y-auto rounded-lg p-5">
      <DialogHeader className="text-left">
        <div className="mb-2 flex items-center gap-2 text-xs uppercase text-muted-foreground"><Crown className="size-4" />Court & Command</div>
        <div className="flex items-center gap-3">{country && <CountryFlag flag={countryFlag(game, country)} empire={country} />}<DialogTitle className="pr-5 text-xl leading-tight break-words">{country?.name ?? "Your country"}</DialogTitle></div>
        <DialogDescription>Your ruler and generals are units on the map, each with a legion that stays with them. Tap one on the map, then tap where it should march.</DialogDescription>
      </DialogHeader>
      <AllianceBadge game={game} id={me} prefix="Your alliance: " onOpen={() => setAllianceOpen(true)} />
      {allianceOpen && <AllianceModal game={game} id={me} onClose={() => setAllianceOpen(false)} />}

      {!L || !ruler ? <p className="text-sm text-muted-foreground">Leaders appear once the game starts.</p> : <>
        <section aria-label="Ruler" className="rounded-md border border-border bg-muted/30 p-3">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary"><Crown className="size-5" /></span>
            <div className="min-w-0">
              <div className="text-xs uppercase tracking-wide text-muted-foreground">{ruler.title}{ruler.reign > 1 ? ` · reign ${ruler.reign}` : ""}</div>
              <div className="text-lg font-semibold leading-tight break-words">{ruler.name}</div>
              <div className="mt-1 text-sm text-muted-foreground">{rulerStatus(game, ruler, me)}</div>
              <Traits traits={ruler.traits} />
            </div>
          </div>
          {ruler.status !== "exiled" && <LegionBar game={game} empire={me} m={null} legion={ruler.legion} label="Royal Guard" size={ruler.size} />}
          <p className="mt-2 text-xs text-muted-foreground">At court: {pct(LEADERS.courtRecruit - 1)} recruitment and {pct(LEADERS.courtDefense - 1)} defence for that city. At the front: {pct(LEADERS.rulerFrontBonus)} attack and defence there. If the Royal Guard is destroyed the ruler falls and an heir takes over.</p>
          {cities.length > 0 && <ul className="mt-3 grid gap-1.5" aria-label="Your cities">
            {cities.map((c) => {
              const here = ruler.status === "resident" && ruler.city === c.cell, going = ruler.status !== "resident" && ruler.status !== "campaigning" && ruler.dest === c.cell;
              return <li key={c.cell} className="flex items-center gap-2 text-sm">
                <MapPin className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">{c.name}{c.capital && <span className="ml-1 text-xs text-muted-foreground">capital</span>}</span>
                {here ? <span className="text-xs font-medium text-primary">Court here</span>
                  : going ? <span className="text-xs text-muted-foreground">On the way</span>
                  : <Button size="sm" variant="outline" disabled={ruler.status === "exiled"} onClick={() => result(act ? act({ type: "court", cell: c.cell }) : orderRuler(game, me, c.cell))}>Move court</Button>}
              </li>;
            })}
          </ul>}
          {enemies.length > 0 && ruler.status !== "exiled" && <div className="mt-3">
            <div className="mb-1.5 text-xs font-medium text-muted-foreground">Lead the Royal Guard to the front</div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Ruler fronts">
              {enemies.map((id) => {
                const e = game.empires[id];
                if (!e) return null;
                const on = ruler.status === "campaigning" && ruler.front === id;
                return <Button key={id} size="sm" variant={on ? "default" : "outline"} aria-pressed={on} disabled={on} className="h-7 max-w-full gap-1.5 px-2 text-xs" onClick={() => result(act ? act({ type: "rulerFront", target: id }) : orderRulerToFront(game, me, id))}>
                  <CountryFlag flag={countryFlag(game, e)} empire={e} /><span className="truncate">{e.name}</span>
                </Button>;
              })}
            </div>
          </div>}
        </section>

        <section aria-label="Generals" className="grid gap-2">
          <h3 className="flex items-center gap-2 text-sm font-semibold"><Swords className="size-4" />Generals ({marshals.length})</h3>
          {marshals.map((m) => <MarshalCard key={m.id} game={game} m={m} enemies={enemies} {...(act ? { act } : {})} onResult={result} />)}
          <p className="text-xs text-muted-foreground">Stars: {LEADERS.starBonus.slice(1).map(pct).join(" / ")} attack and defence once the corps is in position on its front; a weakened corps gives less. Ground around a legion is harder to take. A destroyed corps costs you the marshal; new generals join as your country grows.</p>
        </section>
      </>}
      {feedback && <p role="status" className="break-words text-sm text-muted-foreground">{feedback}</p>}
    </DialogContent>
  </Dialog>;
}

function MarshalCard({ game, m, enemies, act, onResult }: { game: GameState; m: Marshal; enemies: number[]; act?: (action: Action) => string; onResult: (text: string) => void }) {
  const next = nextStarXp(m), prev = LEADERS.starXp[m.stars] ?? 0;
  const progress = next === null ? 100 : Math.min(100, ((m.xp - prev) / Math.max(1, next - prev)) * 100);
  const placed = m.front >= 0 && inPosition(game, m.empire, m.front, m.cell);
  return <article className="rounded-md border border-border p-3" aria-label={`General ${m.name}`}>
    <div className="flex items-center gap-2">
      {m.stirner && <img src={STIRNER_PORTRAIT} alt="Portrait of Max Stirner" width={36} height={36} className="size-9 shrink-0 rounded-full border border-primary object-cover object-top" />}
      <Stars n={m.stars} />
      <span className="min-w-0 flex-1 truncate font-medium">{m.name}</span>
      <label className="flex items-center gap-1.5 text-xs text-muted-foreground">Auto
        <Switch aria-label={`Automatic orders for ${m.name}`} checked={m.auto} onCheckedChange={(on) => { if (act) { onResult(act({ type: "marshalAuto", marshal: m.id, on })); return; } setMarshalAuto(game, m.id, on); onResult(on ? `${m.name} follows the wars automatically` : `${m.name} awaits your orders`); }} />
      </label>
    </div>
    <div className="mt-2 flex items-center gap-2">
      <Progress value={progress} className="h-1.5 flex-1" aria-label="Renown toward next star" />
      <span className="text-[11px] tabular-nums text-muted-foreground">{next === null ? "Max rank" : `${Math.floor(m.xp)}/${next}`}</span>
    </div>
    <Traits traits={m.traits} />
    {m.stirner && <p className="mt-1.5 text-xs text-muted-foreground">If his corps is broken he does not fall — he wanders off and may be hired again.</p>}
    {m.cell >= 0 && <LegionBar game={game} empire={m.empire} m={m} legion={m.legion} label="Corps" />}
    <p className="mt-1.5 text-xs text-muted-foreground">
      {marshalStatus(game, m)}{placed ? ` · ${pct(marshalBonus(m) * (0.4 + 0.6 * legionRatio(game, m.empire, m, m.legion)))}` : ""}
    </p>
    {enemies.length > 0 ? <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={`Front for ${m.name}`}>
      {enemies.map((id) => {
        const e = game.empires[id];
        if (!e) return null;
        const on = m.front === id;
        return <Button key={id} size="sm" variant={on ? "default" : "outline"} aria-pressed={on} className="h-7 max-w-full gap-1.5 px-2 text-xs" onClick={() => onResult(act ? act({ type: "marshalFront", marshal: m.id, front: on ? -1 : id }) : setMarshalFront(game, m.id, on ? -1 : id))}>
          <CountryFlag flag={countryFlag(game, e)} empire={e} /><span className="truncate">{e.name}</span>
        </Button>;
      })}
      <Button size="sm" variant={m.front < 0 ? "default" : "outline"} aria-pressed={m.front < 0} className="h-7 px-2 text-xs" onClick={() => onResult(act ? act({ type: "marshalFront", marshal: m.id, front: -1 }) : setMarshalFront(game, m.id, -1))}>Reserve</Button>
    </div> : <p className="mt-2 text-xs text-muted-foreground">No wars — the corps waits in reserve.</p>}
  </article>;
}

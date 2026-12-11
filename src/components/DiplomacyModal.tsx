import { BIOME_NAMES, formatPopulation, formatTroops } from "@/game/demographics";
import { CountryFlag } from "./CountryFlag";
import { FlagPicker } from "./FlagPicker";
import { countryFlag, pickFlag } from "@/game/flags";
import { useEffect, useState } from "react";
import { Anchor, Check, Coins, Flag, Handshake, HeartHandshake, Mail, MapPin, Shield, ShieldCheck, Swords, X } from "lucide-react";
import { Button } from "./ui/button";
import { AllianceBadge, AllianceModal } from "./AllianceModal";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";
import { acceptProposal, alliesOf, breakTreaty, declineProposal, proposePeace, proposeTreaty, warsOf, treatyKind, treatyLabels, type TreatyKind } from "@/game/alliances";
import { CONFIG } from "@/game/config";
import { factionOf, sendSubsidy, trustOf } from "@/game/factions";
import { canInvade, isAtWar, openWar, realmOf, type Empire, type GameState } from "@/game/state";

export function DiplomacyModal({ game, target, onClose, onWar, onPeace, onResult, onCustomize, onFlagChanged, me = 0, act }: {
  onPeace?: () => void;
  me?: number; act?: (a: { type: "treaty" | "subsidy" | "endTreaty" | "peaceTo" | "war"; target: number; kind?: TreatyKind } | { type: "flag"; flagPick: string }) => string;
  game: GameState; target: number; onCustomize?: () => void; onFlagChanged?: () => void; onClose: () => void; onWar: (via?: "border" | "spot" | "sea") => void; onResult: (text: string) => void;
}) {
  const [, refresh] = useState(0);
  const [feedback, setFeedback] = useState("");
  const [pickingFlag, setPickingFlag] = useState(false);
  const [allianceOpen, setAllianceOpen] = useState(false);
  // The simulation keeps running: re-read treaty state and offer expiry while the dialog is open.
  useEffect(() => {
    const timer = window.setInterval(() => refresh((n) => n + 1), 500);
    return () => window.clearInterval(timer);
  }, []);
  const country = game.empires[target], player = game.empires[me];
  if (!country || !player) return null;
  const treaty = treatyKind(game, me, target), war = isAtWar(game, me, target);
  const puppet = realmOf(game, target) !== target || realmOf(game, me) !== me;
  const offer = game.proposals?.get(target);
  const offerLeft = offer ? Math.max(0, Math.ceil((offer.tick + CONFIG.alliances.proposalTicks - game.tick) / CONFIG.ticksPerSec)) : 0;
  const choices = [
    { kind: "nap" as TreatyKind, Icon: Handshake },
    { kind: "defensive" as TreatyKind, Icon: Shield },
    { kind: "alliance" as TreatyKind, Icon: ShieldCheck },
  ];
  const result = (text: string) => { setFeedback(text); onResult(text); refresh((n) => n + 1); };
  const ranks = { none: 0, nap: 1, defensive: 2, alliance: 3 };
  const allies = country.alive ? alliesOf(game, target) : [];
  const enemies = country.alive ? warsOf(game, target) : [];
  const fightingUs = enemies.includes(me);
  const faction = country.alive ? factionOf(game, target) : null;
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="game-root max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-sm overflow-y-auto rounded-lg p-5">
      <DialogHeader className="text-left">
        <div className="mb-2 flex items-center gap-2 text-xs uppercase text-muted-foreground"><Flag className="size-4" />Diplomacy</div>
        <div className="flex items-center gap-3"><CountryFlag flag={countryFlag(game, country)} empire={country} /><DialogTitle className="pr-5 text-xl leading-tight break-words">{country.name}</DialogTitle></div>
        <DialogDescription>{target === me ? "Your realm" : !country.alive ? "Defeated" : war ? "At war" : treatyLabels[treaty]}{puppet ? " · Overlord controls treaties" : ""}</DialogDescription>
      </DialogHeader>
      {pickingFlag && target === me ? (
        <FlagPicker
          current={country.flagPick}
          onCancel={() => setPickingFlag(false)}
          onPick={(asset) => {
            if (act) {
              result(act({ type: "flag", flagPick: asset }));
            } else if (pickFlag(country, asset)) {
              onFlagChanged?.();
              result("Flag updated");
            }
            setPickingFlag(false);
          }}
        />
      ) : <>
      {!act && offer && offerLeft > 0 && <div role="region" aria-label="Incoming treaty offer" className="rounded-md border border-primary/40 bg-primary/10 p-3">
        <div className="flex items-center gap-2 text-sm font-semibold"><Mail className="size-4 text-primary" />{country.name} offers a {treatyLabels[offer.kind].toLowerCase()}</div>
        <p className="mt-1 text-xs text-muted-foreground">Expires in {offerLeft}s</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Button size="sm" onClick={() => result(acceptProposal(game, target))}><Check />Accept</Button>
          <Button size="sm" variant="outline" onClick={() => result(declineProposal(game, target))}><X />Decline</Button>
        </div>
      </div>}
      <dl className="grid grid-cols-2 gap-4 border-y border-border py-3 text-sm">
        <div><dt className="text-xs text-muted-foreground">Troops</dt><dd className="mt-1 font-semibold tabular-nums">{formatTroops(country.troops + game.offensives.filter((o) => o.from === target).reduce((n, o) => n + Math.max(0, o.troops), 0) + game.fleets.filter((f) => f.empire === target).reduce((n, f) => n + Math.max(0, f.troops), 0))}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Land share</dt><dd className="mt-1 font-semibold tabular-nums">{(country.cells / Math.max(1, game.t.landCount) * 100).toFixed(1)}%</dd></div>
        <div><dt className="text-xs text-muted-foreground">Population</dt><dd className="mt-1 font-semibold tabular-nums">{formatPopulation(country.population ?? 0)}</dd><small className="text-muted-foreground">{country.populationSource ?? "Estimated"}</small></div>
        <div><dt className="text-xs text-muted-foreground">Home biome</dt><dd className="mt-1 font-semibold">{BIOME_NAMES[country.homeBiome ?? 0]}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Military deaths</dt><dd className="mt-1 tabular-nums">{formatTroops(country.militaryCasualties ?? 0)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Civilian deaths</dt><dd className="mt-1 tabular-nums">{formatPopulation(country.civilianLosses ?? 0)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Enemy military losses</dt><dd className="mt-1 tabular-nums">{formatTroops(country.killsInflicted ?? 0)}</dd></div>
      </dl>
      {faction && <AllianceBadge game={game} id={target} onOpen={() => setAllianceOpen(true)} />}
      {allianceOpen && <AllianceModal game={game} id={target} onClose={() => setAllianceOpen(false)} />}
      <CountryList game={game} label="Allies" ids={allies} empty="None (neutral)" />
      <p className="text-xs text-muted-foreground">Your reputation: <span className="font-semibold text-foreground tabular-nums">{Math.round(trustOf(game, me))}</span>/100{trustOf(game, me) < 25 ? " — countries refuse pacts" : ""}</p>
      <CountryList game={game} label="At war with" ids={enemies} empty="At peace" />
      {(country.demilitarizedUntil ?? -1) > game.tick && <p className="text-xs text-muted-foreground">Demilitarized · half troop cap · {(country.demilitarizedUntil ?? game.tick) - game.tick} days remaining</p>}
      {(game.reparations ?? []).filter((r) => r.from === target && r.until > game.tick).map((r) => <p key={`${r.from}-${r.to}`} className="text-xs text-muted-foreground">Reparations to {game.empires[r.to]?.name} · 20% income and recruitment · {r.until - game.tick} days</p>)}
      {target === me && <Button variant="outline" className="justify-start" onClick={() => setPickingFlag(true)}><Flag />Change flag</Button>}
      {target === me && onCustomize && <Button variant="outline" className="justify-start" onClick={() => { onClose(); onCustomize(); }}>Customise country</Button>}
      {target !== me && <>
      {(["border", "spot", "sea"] as const).filter((via) => via === "border" || (war && (via === "sea" || game.combatMode !== "flow"))).map((via) =>
        <Button key={via} variant={via === "border" ? "destructive" : "outline"} className="justify-start" disabled={!country.alive || (!war && !canInvade(game, me, target))} onClick={() => {
          if (act) { onWar(via); onClose(); return; }
          if (!war) openWar(game, me, target);
          if (isAtWar(game, me, target)) { onWar(via); onClose(); }
        }}>{via === "sea" ? <Anchor /> : via === "spot" ? <MapPin /> : <Swords />}{via === "sea" ? "Land by sea at the tapped coast" : via === "spot" ? "Open a front at the tapped spot" : war ? "Launch offensive" : "Declare war"}</Button>)}
      {fightingUs && <Button variant="secondary" className="justify-start" disabled={puppet} onClick={() => onPeace ? onPeace() : result(act ? act({ type: "peaceTo", target }) : proposePeace(game, me, target))}><HeartHandshake />Peace conference</Button>}
      <div className="grid gap-2">
        {choices.map(({ kind, Icon }) => <Button key={kind} variant={treaty === kind ? "secondary" : "outline"} className="justify-start" aria-pressed={treaty === kind}
          disabled={!country.alive || war || puppet || ranks[treaty] >= ranks[kind]} onClick={() => result(act ? act({ type: "treaty", target, kind }) : proposeTreaty(game, me, target, kind))}>
          <Icon />{treatyLabels[kind]}{treaty === kind && <span className="ml-auto text-xs">Active</span>}
        </Button>)}
      </div>
      {treaty !== "none" && !puppet && <Button variant="outline" className="justify-start" onClick={() => result(act ? act({ type: "subsidy", target }) : sendSubsidy(game, me, target, true))}><Coins />Send subsidy (10% of treasury)</Button>}
      {treaty !== "none" && !puppet && <Button variant="ghost" onClick={() => result(act ? act({ type: "endTreaty", target }) : breakTreaty(game, me, target))}>End treaty</Button>}
      </>}
      {feedback && <p role="status" className="break-words text-sm text-muted-foreground">{feedback}</p>}
      </>}
    </DialogContent>
  </Dialog>;
}

/** Small flag chips for a list of countries; long lists collapse into a "+N more" count. */
function CountryList({ game, label, ids, empty }: { game: GameState; label: string; ids: number[]; empty: string }) {
  const shown = ids.slice(0, 8).map((id) => game.empires[id]).filter((e): e is Empire => !!e);
  return <section aria-label={label} className="text-sm">
    <h3 className="text-xs text-muted-foreground">{label}{ids.length > 0 && ` (${ids.length})`}</h3>
    {shown.length === 0 ? <p className="mt-1 text-muted-foreground">{empty}</p> :
      <ul className="mt-1.5 flex flex-wrap gap-1.5">
        {shown.map((e) => <li key={e.id} className="flex max-w-full items-center gap-1.5 rounded-md border border-border bg-muted/40 px-2 py-1 text-xs">
          <CountryFlag flag={countryFlag(game, e)} empire={e} /><span className="truncate">{e.id === 0 && e.name !== "You" ? `${e.name} (you)` : e.name}</span>
        </li>)}
        {ids.length > shown.length && <li className="px-1 py-1 text-xs text-muted-foreground">+{ids.length - shown.length} more</li>}
      </ul>}
  </section>;
}

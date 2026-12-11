// Extra bot judgement layered on the existing systems: balance-of-power pacts, border forts,
// war supplies, capital air defence and a last-resort nuclear doctrine. Bots only; no new saved state.
import { CONFIG } from "./config";
import { aiCoalition, overshadowed } from "./alliances";
import { enemiesOf, militaryStrength } from "./aiStrategy";
import { constructionBlock, marketOrder, stockOf } from "./goods";
import { buildSam, launchNuke, missileTroops, strikeTarget } from "./missiles";
import { capOf, type GameState } from "./state";
import { buildForts } from "./warfare";
import { airEra, airportsOf, buildAirport, yearNow } from "./air";

export const BOT = {
  coalitionChance: 0.05, // per think while a giant dominates the map
  fortWarChance: 0.08, // per think while losing a war
  fortPeaceChance: 0.03, // per think beside a much stronger neighbour
  supplyFloor: 5, supplyOrder: 25, // wartime arms/fuel top-up
  samChance: 0.02, samMinCells: 400, // peacetime air defence over the capital
  nukeChance: 0.25, // per think once the doctrine's conditions hold
  nukeGap: 1500, // days between one country's warheads
  worldNukeGap: 400, // days between any two bot warheads
  nukeOutmatched: 2, // enemies this many times stronger count as an existential threat
  nukeReserve: 1.2, // warhead price multiple a country must hold
  nukeOwnShare: 0.1, // never fire where this share of the blast would be own land
};

// Launch history is advisory pacing only, so it stays out of saves and snapshots.
const nukeLog = new WeakMap<GameState, { world: number; by: Map<number, number> }>();

/** Does this country face destruction: capital lost, hopelessly outmatched, or under nuclear attack? */
export function existentialThreat(s: GameState, id: number): boolean {
  const foes = enemiesOf(s, id);
  if (!foes.length) return false;
  const cap = s.capital[id] ?? -1;
  if (cap >= 0 && s.owner[cap] !== id) return true;
  if (s.missiles?.inFlight.some((m) => m.kind === "nuke" && foes.includes(m.owner))) return true;
  return foes.reduce((n, f) => n + militaryStrength(s, f), 0) > militaryStrength(s, id) * BOT.nukeOutmatched;
}

function ownShare(s: GameState, id: number, cell: number): number {
  const { w, h } = s.t, r = CONFIG.missiles.nukeCraterRadius, cx = cell % w, cy = Math.floor(cell / w);
  let own = 0, all = 0;
  for (let y = Math.max(0, cy - r); y <= Math.min(h - 1, cy + r); y += 2) for (let x = Math.max(0, cx - r); x <= Math.min(w - 1, cx + r); x += 2) {
    if ((x - cx) ** 2 + (y - cy) ** 2 > r * r) continue;
    all++; if (s.owner[y * w + x] === id) own++;
  }
  return all ? own / all : 0;
}

/** Last resort only: one warhead at the enemy heartland when survival is at stake. */
export function botNuke(s: GameState, id: number, random: () => number = Math.random): boolean {
  const log = nukeLog.get(s) ?? { world: -Infinity, by: new Map<number, number>() };
  nukeLog.set(s, log);
  if (s.tick - log.world < BOT.worldNukeGap || s.tick - (log.by.get(id) ?? -Infinity) < BOT.nukeGap) return false;
  if (missileTroops(s, id) < CONFIG.missiles.nukeCost * BOT.nukeReserve || !existentialThreat(s, id)) return false;
  const pick = strikeTarget(s, id, random);
  if (!pick || ownShare(s, id, pick.target) > BOT.nukeOwnShare) return false;
  if (typeof launchNuke(s, id, pick.target) === "string") return false;
  log.world = s.tick; log.by.set(id, s.tick);
  return true;
}

export function botBrain(s: GameState, id: number, random: () => number = Math.random) {
  const e = s.empires[id];
  if (!e?.alive || e.isPlayer || s.phase !== "play" || e.cells <= 0) return;
  if (random() < BOT.coalitionChance) aiCoalition(s, id);
  const foes = enemiesOf(s, id), atWar = foes.length > 0;
  if (atWar) {
    for (const good of ["arms", "fuel"] as const) if (stockOf(s, id, good) < BOT.supplyFloor) marketOrder(s, id, good, BOT.supplyOrder, "buy");
    if (random() < BOT.nukeChance && botNuke(s, id, random)) return;
  }
  const losing = atWar && foes.reduce((n, f) => n + militaryStrength(s, f), 0) > militaryStrength(s, id);
  if (random() < (losing ? BOT.fortWarChance : atWar ? 0 : BOT.fortPeaceChance) && (losing || overshadowed(s, id))) {
    // Short of steel for the works: buy it rather than leave the border open.
    if (constructionBlock(s, id, CONFIG.goods.fortSteel, CONFIG.goods.fortDollars)) marketOrder(s, id, "steel", CONFIG.goods.fortSteel * 3, "buy");
    buildForts(s, id);
  }
  // Air force: one airport per ~600 cells (min one), and in war focus patrols on the strongest enemy.
  if (airEra(yearNow(s)) > 0) {
    const have = airportsOf(s, id).length, want = Math.min(4, Math.max(1, Math.floor(e.cells / 600)));
    if (have < want && random() < (atWar ? 0.06 : 0.02)) buildAirport(s, id);
    if (atWar && have) {
      const foe = foes.reduce((m, f) => militaryStrength(s, f) > militaryStrength(s, m) ? f : m, foes[0]!);
      const fc = s.capital[foe] ?? -1;
      if (fc >= 0 && s.owner[fc] === foe) e.airPatrol = fc; else delete e.airPatrol;
    } else delete e.airPatrol;
  }
  const cap = s.capital[id] ?? -1;
  if (!atWar && !s.noMissiles && cap >= 0 && e.cells >= BOT.samMinCells && random() < BOT.samChance && e.troops >= CONFIG.missiles.samCost + capOf(e) * CONFIG.missiles.ai.peaceReserveShare &&
    !s.missiles?.sams?.some((x) => x.owner === id)) buildSam(s, id, cap);
}

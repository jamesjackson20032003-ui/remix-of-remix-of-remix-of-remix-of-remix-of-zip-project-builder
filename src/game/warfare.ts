// Fortifications, founded towns, puppet states. Pure simulation helpers.
import { emitEvent } from "./events";
import { CONFIG } from "./config";
import { markFlowChange } from "./flow";
import { legionDefense } from "./leaders";
import { resetPuppetDiplomacy } from "./peace";
import { canInvade, capture, currentWars, endWar, isAllied, isAtWar, launch, msg, type GameState } from "./state";
import { constructionBlock, payConstruction } from "./goods";

export interface Town { cell: number; x: number; y: number; owner: number; founder: number; name: string }
export interface Treaty { victor: number; loser: number }

const pairKey = (a: number, b: number) => Math.min(a, b) * 4096 + Math.max(a, b);
const TOWN_NAMES = ["Newport", "Ashford", "Riverton", "Kingsbridge", "Stonehaven", "Westfield", "Eastmarch", "Northgate", "Southwold", "Fairhaven", "Oakridge", "Highmoor", "Redwater", "Marbury", "Greenhold", "Ironvale"];

function ensure(s: GameState) {
  const n = s.owner.length;
  s.fort ??= new Uint8Array(n);
  s.townAt ??= new Int16Array(n).fill(-1);
  s.towns ??= [];
  s.overlord ??= new Map();
  return s;
}

export const overlordOf = (s: GameState, id: number) => s.overlord?.get(id) ?? -1;

/** Forts stack up to this many levels; each level adds one base bonus step. */
export const FORT_MAX = 5;
export const fortMult = (lvl: number) => 1 + (CONFIG.fortDefBonus - 1) * Math.min(FORT_MAX, lvl);

/** Fortify own border cells facing a foreign country, preferring countries at war. */
export function buildForts(s: GameState, id: number, _share = 0.15): number {
  ensure(s);
  const e = s.empires[id];
  if (!e?.alive) return 0;
  const { w } = s.t, n = s.owner.length, owner = s.owner, fort = s.fort!;
  if (e.troops < CONFIG.fortCost) return 0;
  if (constructionBlock(s, id, CONFIG.goods.fortSteel, CONFIG.goods.fortDollars)) return 0;
  const war: number[] = [], other: number[] = [];
  for (let c = 0; c < n; c++) {
    if (owner[c] !== id || fort[c] >= FORT_MAX) continue;
    const x = c % w;
    let foe = -1;
    if (x > 0 && owner[c - 1] >= 0 && owner[c - 1] !== id) foe = owner[c - 1];
    else if (x < w - 1 && owner[c + 1] >= 0 && owner[c + 1] !== id) foe = owner[c + 1];
    else if (c >= w && owner[c - w] >= 0 && owner[c - w] !== id) foe = owner[c - w];
    else if (c + w < n && owner[c + w] >= 0 && owner[c + w] !== id) foe = owner[c + w];
    if (foe < 0 || isAllied(s, id, foe)) continue;
    (isAtWar(s, id, foe) ? war : other).push(c);
  }
  const cells = war.length ? war : other;
  const count = Math.min(cells.length, CONFIG.fortMaxCells);
  for (let k = 0; k < count; k++) {
    const pick = k + Math.floor(Math.random() * (cells.length - k));
    [cells[k], cells[pick]] = [cells[pick], cells[k]];
    fort[cells[k]]++;
    markFlowChange(s, cells[k]);
  }
  if (count) { e.troops -= CONFIG.fortCost; payConstruction(s, id, CONFIG.goods.fortSteel, CONFIG.goods.fortDollars); }
  if (count && (e.isPlayer || count >= 20)) msg(s, `${e.name} fortifies ${count} border positions`);
  return count;
}

function cityCells(s: GameState, id: number): number[] {
  const out: number[] = [];
  if (s.capital[id] >= 0) out.push(s.capital[id]);
  for (const city of s.importantCities[id] ?? []) if (city.cell >= 0) out.push(city.cell);
  for (const t of s.towns ?? []) if (t.owner === id) out.push(t.cell);
  return out;
}

/** Found a town in the owned interior farthest from existing cities. Returns its name or null. */
export function foundTown(s: GameState, id: number, random: () => number = Math.random): string | null {
  ensure(s);
  const e = s.empires[id];
  if (!e?.alive || e.troops < CONFIG.townCost) return null;
  if (constructionBlock(s, id, CONFIG.goods.citySteel, CONFIG.goods.cityDollars)) return null;
  const towns = s.towns!.filter((t) => t.owner === id).length;
  if (towns >= CONFIG.townMaxPerEmpire || (!e.isPlayer && towns >= CONFIG.aiStructureMax)) return null;
  const { w } = s.t, n = s.owner.length, owner = s.owner;
  const cities = cityCells(s, id).map((c) => [c % w, (c / w) | 0]);
  let best = -1, bestD = CONFIG.townMinDistance ** 2;
  for (let k = 0; k < 600; k++) {
    const c = Math.floor(random() * n);
    if (owner[c] !== id || s.townAt![c] >= 0 || s.capitalAt[c] >= 0 || s.importantAt[c] >= 0) continue;
    const x = c % w;
    if (x === 0 || x === w - 1 || c < w || c + w >= n) continue;
    if (owner[c - 1] !== id || owner[c + 1] !== id || owner[c - w] !== id || owner[c + w] !== id) continue;
    const y = (c / w) | 0;
    let d = Infinity;
    for (const [cx, cy] of cities) d = Math.min(d, (cx - x) ** 2 + (cy - y) ** 2);
    if (d > bestD) { bestD = d; best = c; }
  }
  if (best < 0) return null;
  const used = new Set(s.towns!.map((t) => t.name));
  let name = TOWN_NAMES.find((t) => !used.has(t)) ?? `${TOWN_NAMES[s.towns!.length % TOWN_NAMES.length]} ${s.towns!.length}`;
  if (used.has(name)) name = `${name} II`;
  s.townAt![best] = s.towns!.length;
  s.towns!.push({ cell: best, x: (best % w) + 0.5, y: ((best / w) | 0) + 0.5, owner: id, founder: id, name });
  e.troops -= CONFIG.townCost;
  payConstruction(s, id, CONFIG.goods.citySteel, CONFIG.goods.cityDollars);
  msg(s, `${e.name} founds the city of ${name}`);
  return name;
}

/** Ownership side-effects when a cell changes hands. */
export function onWarfareCapture(s: GameState, c: number, by: number) {
  if (s.fort?.[c]) s.fort[c] = 0;
  const ti = s.townAt?.[c] ?? -1;
  if (ti >= 0) {
    const town = s.towns![ti];
    if (town.owner !== by) msg(s, `${s.empires[by].name} captures ${town.name}`);
    town.owner = by;
  }
}

/** Extra defender multiplier from forts and towns at a cell. */
export function warfareDefense(s: GameState, c: number): number {
  let m = 1;
  if (s.fort?.[c]) m *= fortMult(s.fort[c]);
  if ((s.townAt?.[c] ?? -1) >= 0) m *= CONFIG.townDefenseMult;
  const mt = s.t.mountain?.[c] ?? 0;
  if (mt) m *= 1 + (CONFIG.mountainDefBonus - 1) * Math.min(1, mt / 160);
  return m;
}

/** Flow attack chance multiplier into a target cell. */
export function warfareFlowMult(s: GameState, target: number): number {
  let m = 1;
  if (s.fort?.[target]) m /= fortMult(s.fort[target]);
  if ((s.townAt?.[target] ?? -1) >= 0) m /= CONFIG.townDefenseMult;
  if (s.t.mountain?.[target]) m *= CONFIG.mountainFlowPenalty;
  return m / legionDefense(s, target); // ground held by a leader's legion
}

export function makePuppet(s: GameState, overlord: number, puppet: number) {
  ensure(s);
  const E = s.empires;
  if (!E[overlord]?.alive || !E[puppet]?.alive || overlord === puppet) return;
  // Former puppets of the defeated country are freed, never handed to the new overlord.
  for (const [p, o] of [...(s.overlord ?? [])]) if (o === puppet) liberatePuppet(s, p, overlord);
  const P = E[puppet], b = E[overlord].color;
  if (!P.origName) {
    P.origName = P.name; P.origColor = [...P.color] as [number, number, number];
    P.origAllies = [...s.empires.filter((x) => x.id !== puppet && x.id !== overlord && isAllied(s, puppet, x.id)).map((x) => x.id)];
  }
  resetPuppetDiplomacy(s, puppet);
  s.allies.add(pairKey(overlord, puppet));
  s.overlord?.set(puppet, overlord);
  P.name = `Puppet ${P.origName}`;
  P.color = [b[0] * CONFIG.puppetShade, b[1] * CONFIG.puppetShade, b[2] * CONFIG.puppetShade];
  for (let c = 0; c < s.owner.length; c++) if (s.owner[c] === puppet) markFlowChange(s, c);
  const text = `${P.origName} capitulates and becomes a puppet of ${E[overlord].name}`;
  msg(s, text); emitEvent(s, "capitulation", "Country capitulated", text, [puppet, overlord]);
}

/** Free a puppet: restore its name and colours. When `liberator` was its ally, it also regains lost land. */
export function liberatePuppet(s: GameState, puppet: number, liberator = -1) {
  const P = s.empires[puppet], lord = s.overlord?.get(puppet);
  if (!P || lord === undefined) return;
  s.overlord?.delete(puppet);
  s.allies.delete(pairKey(puppet, lord));
  if (P.origName) P.name = P.origName;
  if (P.origColor) P.color = P.origColor;
  const friend = liberator >= 0 && (P.origAllies?.includes(liberator) || isAllied(s, puppet, liberator));
  delete P.origName; delete P.origColor; delete P.origAllies;
  // The overlord's wars were never the puppet's own: a freed country starts at peace with a truce.
  const foes = new Set<number>();
  for (const k of s.wars.keys()) {
    const a = Math.floor(k / 4096), b = k % 4096;
    if (a === puppet) foes.add(b); else if (b === puppet) foes.add(a);
  }
  if (liberator >= 0) foes.add(liberator);
  for (const foe of foes) {
    endWar(s, puppet, foe);
    s.godWarUntil?.delete(pairKey(puppet, foe));
    (s.truces ??= new Map()).set(pairKey(puppet, foe), s.tick + CONFIG.aiStrategy.truceTicks);
  }
  for (let c = 0; c < s.owner.length; c++) if (s.owner[c] === puppet) markFlowChange(s, c);
  if (!P.alive) return;
  let regained = 0;
  if (friend) {
    const init = s.t.initialOwner, taken = s.flow.takenFrom;
    for (let c = 0; c < s.owner.length; c++) {
      const o = s.owner[c];
      if (o < 0 || o === puppet) continue;
      if ((init && init[c] === puppet) || taken[c] === puppet) { capture(s, c, puppet); regained++; }
    }
  }
  const text = `${P.name} regains independence${regained ? ` and recovers ${regained} lost territories` : ""}`;
  msg(s, text); emitEvent(s, "liberation", "Independence restored", text, [puppet]);
}

/** Called when a country's capital falls to an enemy. */
export function onCapitalFallen(s: GameState, loser: number, victor: number, random: () => number = Math.random) {
  const E = s.empires;
  // A defeated overlord lets its puppets go; the victor's allies get their land back.
  if (s.overlord?.size && isAtWar(s, victor, loser))
    for (const [p, o] of [...s.overlord]) if (o === loser && p !== victor) liberatePuppet(s, p, victor);
  if (!E[loser]?.alive || !E[victor]?.alive || E[loser].isPlayer || overlordOf(s, loser) >= 0) return;
  if (!isAtWar(s, victor, loser)) return;
  if (E[victor].isPlayer) {
    if (s.pendingTreaty?.loser !== loser) { msg(s, `${E[loser].name}'s capital has fallen`); emitEvent(s, "capitulation", "Capital has fallen", `${E[loser].name} awaits your terms`, [loser, victor]); }
    s.pendingTreaty = { victor, loser }; return;
  }
  // Revolutionary wars end in total annexation, never a polite puppet.
  if (E[victor].revolt || E[loser].revolt) {
    msg(s, `${E[victor].name} annexes ${E[loser].name}`);
    emitEvent(s, "capitulation", "Total victory", `${E[victor].name} annexes ${E[loser].name}`, [loser, victor]);
    for (let c = 0; c < s.owner.length && E[loser].alive; c++) if (s.owner[c] === loser) capture(s, c, victor);
    return;
  }
  if (random() < CONFIG.aiPuppetChance * (s.chaosMode ? 0.25 : 1)) makePuppet(s, victor, loser);
}

/** Puppets pay tribute, join their overlord's wars and are freed if the overlord falls. */
export function syncPuppets(s: GameState) {
  if (!s.overlord?.size) return;
  const E = s.empires;
  for (const [p, o] of [...s.overlord]) {
    if (!E[p]?.alive) { s.overlord.delete(p); continue; }
    if (!E[o]?.alive) { liberatePuppet(s, p); continue; }
    s.allies.add(pairKey(p, o));
    for (const [a, b] of currentWars(s)) {
      const foe = a === o ? b : b === o ? a : -1;
      if (foe < 0 || !canInvade(s, p, foe) || isAtWar(s, p, foe)) continue;
      s.wars.set(pairKey(p, foe), s.tick);
      launch(s, p, foe, E[p].troops * 0.3);
    }
    // Keep an army on every shared front of the overlord's wars.
    if (s.combatMode === "flow" || E[p].isPlayer) continue;
    for (const [a, b] of currentWars(s)) {
      const foe = a === o ? b : b === o ? a : -1;
      if (foe < 0 || !isAtWar(s, p, foe) || s.offensives.some((x) => x.from === p && x.target === foe)) continue;
      if (E[p].troops >= CONFIG.minOffensiveTroops * 2) launch(s, p, foe, E[p].troops * 0.3);
    }
  }
}

/** AI construction choices, run on each AI think. */
export function aiWarfare(s: GameState, id: number, random: () => number = Math.random) {
  const e = s.empires[id];
  const threatened = s.offensives.some((o) => o.target === id && o.troops > 0);
  if (threatened && random() < 0.12 * (1.4 - e.personality.aggression)) buildForts(s, id, 0.1);
  if (e.cells > CONFIG.townMinCells && random() < 0.04) foundTown(s, id, random);
}


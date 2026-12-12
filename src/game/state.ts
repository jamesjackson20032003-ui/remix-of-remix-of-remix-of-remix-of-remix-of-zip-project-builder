// Pure game simulation. No DOM, no rendering.
// Combat model: Offensives contain Fronts (contiguous border runs). Fronts
// advance as waves ordered by friendly-neighbor count, strength ratios decide
// speed and breakthroughs, and
// fleets carry troops across any distance of open water.
import { airRaids, combatMult } from "./air";
import { stepToolsStatuses, toolsAiFrozen, toolsRecruitment, type ToolsStatus } from "./extraDevCommands";
import { labelsFromGrid, type LabelTarget } from "./gridAnalysis";
import { allocateAttack, canAffordWar, createTreasury, ensure, onCityCaptured, outOfCoins, stepTreasury, type TreasuryState } from "./treasury";
import { LAND, type Terrain } from "./terrain";
import { CONFIG } from "./config";
import { offerPeaceConference, rememberOccupation, rememberWar, recruitmentReparations, type PeaceWar, type Reparation } from "./peace";
import { blocLandTaker, factionOf, recoverTrust } from "./factions";
import { areaScale, distanceScale } from "./mapSize";
import type { Personality, Scenario } from "./scenarios";
import { createCultureState, stepCultures, welcomeBack, type CultureState } from "./cultures";
import { capitalOccupied, cityDefense, cityOperationsMultiplier, canTakeCity, updateCitySupply, supplyOffload } from "./capitalBattles";
import { placeImportantCities, type CapitalCity } from "./capitals";
import { aiSeekAlliance, callToArms, expireProposals, neighborSteps } from "./alliances";
import { emitEvent, type GameEvent } from "./events";
import { aiWarfare, onCapitalFallen, onWarfareCapture, syncPuppets, warfareDefense } from "./warfare";
import { createFlowState, markFlowChange, rebuildFlowBorder, stepFlowSupply, type CombatMode, type FlowState } from "./flow";
import { createTokenState, fightTokensSteps, planTokensSteps, runSteps, syncGuards, syncTokens, type TokenState } from "./tokens";
import { aiMissiles, stepMissiles } from "./missiles";
import { exhaustedPeace, peaceTarget, pickWarTarget, weariness, pressTargets } from "./aiStrategy";
import type { CountryLeaders } from "./leaderTraits";
import { legionDefense, noteCapture, rulerRecruitMult, stepLeaders, type LeaderState } from "./leaders";
import { stepChaos } from "./chaos";
import { ensureUniqueColors } from "./uniqueColors";
import { COUNTRY_LIMIT } from "./chaosIdentity";
import { botBrain } from "./botBrain";
import { freeplayFounders, nameFreeplayFounders, stepFreeplay } from "./freeplay";
import { initializeDemography, transferPopulation, displacePopulation, tickPopulationFlow, recordMilitaryLoss, biomeCombat, type Demography } from "./demographics";
import { armsMultiplier, createGoods, fuelMultiplier, stepGoods, type GoodsState } from "./goods";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export interface Empire {
  airports?: number[]; // airport cells (air.ts)
  airRaid?: number; // cell of the latest bombing raid (air.ts)
  airPatrol?: number; // air superiority focus cell
  banks?: number; // purchased banks follow the country through slot swaps and snapshots
  toolsStatus?: ToolsStatus;
  id: number;
  /** Chaos revolution birth: parent country and tick (splinters wait a year). */
  revolt?: { parent: number; tick: number };
  name: string;
  color: [number, number, number];
  troops: number;
  cells: number;
  alive: boolean;
  isPlayer: boolean;
  personality: Personality;
  culture?: number; // for rebel states: the culture index they fight for
  nextThink: number;
  reserveShare: number; // troops held back for defense
  origName?: string; // puppets: pre-capitulation name and colours, restored on liberation
  origColor?: [number, number, number];
  origAllies?: number[];
  flagIdentity?: string; // immutable original entity name, follows country slot swaps
  flagSeed?: number; // explicit procedural override, retained through rename/switch
  flagPick?: string; // OpenFront library asset chosen in the flag picker; beats every automatic source
  flagSvg?: string; // studio-designed flag (SVG data URL); used when no picker choice is set
  population?: number; // millions of civilians on currently controlled land
  populationSource?: string;
  populationCap?: boolean;
  popScale?: number | undefined; // shared divisor turning real population into the army scale
  homeBiome?: number;
  militaryCasualties?: number; // thousands
  killsInflicted?: number; // thousands
  civilianLosses?: number; // millions
  leaderDef?: CountryLeaders; // map-maker ruler and marshals; follows the country through slot swaps
  troopCapFactor?: number;
  demilitarizedUntil?: number;
}

/** A named map-maker alliance. Membership is by Empire object (stable through slot swaps and renames). */
export interface Bloc {
  name: string;
  color: [number, number, number];
  flagSvg?: string;
  flagPick?: string;
  ruler?: import("./leaderTraits").RulerDef;
  land: import("./customDiplomacy").LandPolicy;
  members: Set<Empire>;
  leader: Empire;
  landTo: Empire;
}

export interface Front {
  cells: Int32Array; // border cells on the defender's side
  width: number;
  cx: number;
  cy: number;
  atkx: number; // attacker-side centroid (arrow tail)
  atky: number;
  dirx: number; // direction of advance
  diry: number;
  ratio: number; // last attacker:defender strength ratio
  gained: number; // cells captured on the last tick
  threat: boolean; // receives the defender's reserve
  reserve: number; // defender reserve strength added on this front
}

export interface Offensive {
  toolsHeld?: boolean;
  id: number;
  from: number;
  target: number; // owner id, or -1 for open land
  troops: number;
  origin: number; // cell it was launched from
  axis: { x: number; y: number } | null; // player-set direction of advance
  focus: { x: number; y: number } | null; // narrow spearhead point; null = whole border
  fronts: Front[];
  breakthrough: number; // ticks of pulse remaining
  stalled: number;
  weakTicks: number; // consecutive ticks under retreatRatio
  disorgUntil: number; // tick until landing disorganization applies
  beachhead?: boolean; // Established only by a seaborne expedition.
  port?: number; // Expedition's supply port.
  order: "advance" | "hold"; // hold = stop advancing and reinforce the line
  startTick: number; // when the offensive began (war weariness)
  reliefCapital?: number; // fixed original city destination, not a moving spearhead
  splits?: number; // Tokens: extra divisions created by splitting
  sector?: { x: number; y: number; r: number }; // Fronts: independent local front around this point; absent = whole border
}

export interface Fleet {
  id: number;
  empire: number;
  troops: number;
  landing: number; // destination shore cell
  region: number; // landmass of the landing shore (one ship per empire per region)
  port: number;
  path: Int32Array;
  pos: number; // index into path
  wait: number; // ticks spent on the current cell
  target?: number; // intended owner, retained while troops travel
  coins?: number; // Flow mode: allocated treasury travelling with the transport
  mode?: "land" | "sea"; // land convoys traverse third countries without claiming transit cells
  embarkIndex?: number; // allied-port routes: path index where the overland march ends and the sea voyage begins
  homebound?: boolean; // access revoked mid-march: the column returns home and disbands
}

export interface Pocket {
  empire: number;
  cells: number[];
  cx: number;
  cy: number;
  age: number; // ticks since supply was lost
  seaSupplied: boolean;
}

export interface GameMessage {
  text: string;
  tick: number;
}

export interface GameState {
  peaceWars?: Map<number, PeaceWar>;
  reparations?: Reparation[];
  demography?: Demography;
  trust?: Map<number, number>; // reputation per country (factions.ts); missing = neutral
  t: Terrain;
  sc: Scenario;
  owner: Int16Array;
  empires: Empire[];
  offensives: Offensive[];
  fleets: Fleet[];
  pockets: Pocket[];
  messages: GameMessage[];
  events: GameEvent[];
  nextEventId: number;
  capital: Int32Array;
  capitalCities: (CapitalCity | undefined)[];
  capitalAt: Int16Array; // cell -> founding city empire, -1 elsewhere
  importantCities: CapitalCity[][]; // per empire: its major cities besides the capital, largest first
  importantAt: Int16Array; // cell -> founding major-city empire, -1 elsewhere
  siegeProgress: Uint16Array;
  siegeAttacker: Int16Array;
  siegeLast: Int32Array;
  supplied: Uint8Array; // connected to own capital (or sea-supplied pocket)
  debug: boolean;
  tick: number;
  phase: "spawn" | "play" | "won" | "lost";
  stamp: Int32Array;
  stampN: number;
  nextId: number;
  allies: Set<number>; // pair keys of allied empire ids (editable in god mode)
  naps: Set<number>;
  defensivePacts: Set<number>;
  godMode: boolean; // AI no longer starts wars on its own; the user directs them
  spectator?: boolean; // god-mode observer: no player country, no win/loss
  initialWarsStarted: boolean;
  blocs?: Bloc[]; // studio-map alliances; members are Empire objects so ID swaps never break them
  cultures: CultureState | null; // rebellion state when the map has culture data
  culturesOn: boolean; // user setting: rebellions enabled
  noMissiles?: boolean; // multiplayer host rule: SAMs, silos and launches refused
  globeView?: boolean; // multiplayer host rule: open the shared match on the 3D globe
  chaosMode?: boolean; // optional randomized AI-world events; player internal state is protected
  combatMode: CombatMode;
  tokens?: TokenState;
  flow: FlowState;
  treasury: TreasuryState;
  goods: GoodsState;
  godWarUntil?: Map<number, number>; // god-forced war pair -> earliest tick peace is allowed
  wars: Map<number, number>; // diplomatic pair -> start tick, independent of armies
  peakCells: number[]; // largest size each empire ever reached (collapse rule)
  lastLost: number[]; // tick each empire last lost a cell
  showBridges: "off" | "faint" | "full";
  fort?: Uint8Array; // 1 = fortified cell
  towns?: import("./warfare").Town[];
  townAt?: Int16Array; // cell -> town index
  overlord?: Map<number, number>; // puppet -> overlord
  pendingTreaty?: import("./warfare").Treaty; // player victory awaiting a choice
  missiles?: import("./missiles").MissileState;
  lastAiWar?: number; // tick of the latest AI-declared war (staggers new AI wars)
  truces?: Map<number, number>; // pair key -> tick until which AI countries won't re-declare after a negotiated peace
  proposals?: Map<number, { kind: "nap" | "defensive" | "alliance"; tick: number }>; // AI treaty offers awaiting the player's answer
  proposalCooldowns?: Map<number, number>; // AI id -> tick until it may propose to the player again
  bridgeOrphan: Uint16Array; // ticks an owned bridge cell has been cut off from its owner's land
  flagRandomMode?: boolean;
  leaders?: LeaderState; // rulers and field marshals, created when play starts
}

export const TICKS_PER_SEC = CONFIG.ticksPerSec;

// Rivers are impassable except at fords (fords are the weak crossing points).
const onRiver = (t: Terrain, c: number) => !!t.river[c] && !t.ford[c];

const riverBank = (t: Terrain, c: number) => {
  if (t.ford[c]) return false;
  const x = c % t.w;
  return (
    (x > 0 && onRiver(t, c - 1)) ||
    (x < t.w - 1 && onRiver(t, c + 1)) ||
    (c >= t.w && onRiver(t, c - t.w)) ||
    (c + t.w < t.w * t.h && onRiver(t, c + t.w))
  );
};
const passable = (t: Terrain, c: number) => t.terrain[c] === LAND && !onRiver(t, c) && (!t.playable || !!t.playable[c]);

const hex = (h: string): [number, number, number] => {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** Population in army-scale units (real millions divided by the game's shared divisor). */
export const armyPopulation = (e: Empire) => (e.population ?? 0) / (e.popScale ?? 1);
/** Troop ceiling in thousands; never above a fifth of the real civilian population. */
export const capOf = (e: Empire) => (e.populationCap ? Math.max(0.05, Math.min(50 + armyPopulation(e) * 100, (e.population ?? 0) * 200)) : 50 + e.cells * 25) * (e.troopCapFactor ?? 1);

const SYL_A = ["Ar", "Bel", "Cal", "Dor", "El", "Fen", "Gal", "Hal", "Ist", "Kar", "Lor", "Mer", "Nor", "Os", "Pel", "Quen", "Ros", "Sal", "Tor", "Ul", "Val", "Wes", "Zan", "Ery", "Thal", "Brin", "Vor", "Mal"];
const SYL_B = ["a", "ia", "on", "ar", "en", "is", "or", "an", "eth", "ura", "ova", "ica", "and", "eria", "os", "ath", "ium", "ene"];
/** Unique random country names for generated maps. */
export function randomNames(n: number): string[] {
  const out = new Set<string>();
  for (let k = 0; out.size < n && k < 5000; k++) {
    const a = SYL_A[(Math.random() * SYL_A.length) | 0];
    const mid = Math.random() < 0.35 ? SYL_B[(Math.random() * SYL_B.length) | 0].slice(0, 2) + "d" : "";
    out.add(a + mid + SYL_B[(Math.random() * SYL_B.length) | 0]);
  }
  return [...out];
}

const pairKey = (a: number, b: number) => Math.min(a, b) * 4096 + Math.max(a, b);

export function createGame(t: Terrain, sc: Scenario): GameState {
  if (sc.freeplay) sc = { ...sc, empires: freeplayFounders(t) };
  if (sc.empires.length + (t.initialOwner ? 0 : 1) > COUNTRY_LIMIT) {
    throw new Error("This map exceeds the 250-country limit. Reduce its country count.");
  }
  if (t.initialOwner && sc.empires.length === 0) {
    throw new Error("This map has no countries. Add a country or choose another map.");
  }
  if (!t.initialOwner && sc.randomNames) {
    const names = randomNames(sc.empires.length);
    sc = { ...sc, empires: sc.empires.map((d, i) => ({ ...d, name: names[i] ?? d.name })) };
  }
  const empires: Empire[] = t.initialOwner ? sc.empires.map((d, id) => ({
    id, name: d.name, color: hex(d.color), troops: 0, cells: 0,
    alive: true, isPlayer: false, personality: d.personality,
    nextThink: Math.floor(Math.random() * 10), reserveShare: CONFIG.reserveShare,
    ...(d.flagPick ? { flagPick: d.flagPick } : {}), ...(d.flagSvg ? { flagSvg: d.flagSvg } : {}),
    ...(d.leaders ? { leaderDef: d.leaders } : {}),
  })) : [
    {
      id: 0,
      name: sc.player.name,
      color: hex(sc.player.color),
      troops: sc.startTroops,
      cells: 0,
      alive: true,
      isPlayer: true,
      personality: { aggression: 0, expandBias: 0, naval: 0 },
      nextThink: 0,
      reserveShare: CONFIG.reserveShare,
    },
    ...sc.empires.map((d, i) => ({
      id: i + 1,
      name: d.name,
      color: hex(d.color),
      troops: sc.startTroops,
      cells: 0,
      alive: true,
      isPlayer: false,
      personality: d.personality,
      nextThink: Math.floor(Math.random() * 10),
      reserveShare: CONFIG.reserveShare,
      ...(d.leaders ? { leaderDef: d.leaders } : {}),
    })),
  ];
  const n = t.w * t.h;
  for (const e of empires) e.flagIdentity = e.name;
  const s: GameState = {
    t,
    sc,
    owner: t.initialOwner ? new Int16Array(t.initialOwner) : new Int16Array(n).fill(-1),
    empires,
    offensives: [],
    fleets: [],
    pockets: [],
    messages: [],
    events: [],
    nextEventId: 1,
    capital: new Int32Array(empires.length).fill(-1),
    capitalCities: t.capitalCities ? [...t.capitalCities] : [],
    capitalAt: new Int16Array(n).fill(-1),
    importantCities: t.importantCities ? t.importantCities.map((list) => [...(list ?? [])]) : [],
    importantAt: new Int16Array(n).fill(-1),
    siegeProgress: new Uint16Array(n),
    siegeAttacker: new Int16Array(n).fill(-1),
    siegeLast: new Int32Array(n).fill(-1),
    peakCells: [],
    lastLost: [],
    showBridges: "faint",
    bridgeOrphan: new Uint16Array(n),
    supplied: new Uint8Array(n),
    debug: false,
    tick: 0,
    phase: "spawn",
    stamp: new Int32Array(n),
    stampN: 0,
    nextId: 1,
    allies: new Set(),
    naps: new Set(),
    defensivePacts: new Set(),
    godMode: false,
    initialWarsStarted: false,
    cultures: null,
    culturesOn: true,
    combatMode: "flow",
    flow: createFlowState(n),
    treasury: createTreasury(n),
    goods: createGoods(),
    wars: new Map(),
    proposals: new Map(),
    proposalCooldowns: new Map(),
  };
  const idOf = (name: string) => empires.findIndex((e) => e.name === name);
  // Built-in scenarios start with no alliances (countries forge them during play); studio maps
  // carry the map-maker's alliances and pacts.
  if (sc.custom) {
    const link = (set: Set<number>, pairs: [string, string][] | undefined) => {
      for (const [x, y] of pairs ?? []) { const a = idOf(x), b = idOf(y); if (a >= 0 && b >= 0 && a !== b) set.add(pairKey(a, b)); }
    };
    link(s.allies, sc.alliances);
    link(s.naps, sc.naps);
    link(s.defensivePacts, sc.defensivePacts);
    s.blocs = (sc.blocs ?? []).flatMap((b) => {
      const members = new Set(b.members.map(idOf).filter((i) => i >= 0).map((i) => empires[i]!));
      const leader = empires[idOf(b.leader)], landTo = empires[idOf(b.landTo)] ?? leader;
      if (!members.size || !leader || !landTo) return [];
      return [{ name: b.name, color: hex(b.color), land: b.land, members, leader, landTo,
        ...(b.flagSvg ? { flagSvg: b.flagSvg } : {}), ...(b.flagPick ? { flagPick: b.flagPick } : {}), ...(b.ruler ? { ruler: b.ruler } : {}) }];
    });
  }
  if (sc.freeplay) nameFreeplayFounders(s);
  s.cultures = createCultureState(s);
  if (t.initialOwner) {
    for (let c = 0; c < n; c++) {
      const id = s.owner[c];
      if (id < 0 || !passable(t, c)) continue;
      const e = empires[id];
      if (!e) continue;
      e.cells++;
      if (s.capital[id] < 0) s.capital[id] = c;
    }
    for (const e of empires) {
      e.alive = e.cells > 0;
      e.troops = e.cells * 2;
      const city = s.capitalCities[e.id];
      // Real countries with an off-map or unknown capital do not get a fake city.
      if (t.capitalCities) s.capital[e.id] = city?.cell ?? -1;
      else if (s.capital[e.id] >= 0) s.capitalCities[e.id] = { cell: s.capital[e.id], name: `${e.name} capital`, x: s.capital[e.id] % t.w + 0.5, y: Math.floor(s.capital[e.id] / t.w) + 0.5 };
    }
  }
  if (sc.custom) {
    const forts = (sc.custom.forts ?? []).filter((f) => s.owner[f.cell] >= 0 && t.terrain[f.cell] === LAND);
    if (forts.length) {
      s.fort = new Uint8Array(n);
      for (const f of forts) s.fort[f.cell] = Math.max(1, Math.min(5, f.level | 0));
    }
    const sites = (sc.custom.sites ?? []).filter((site) => s.owner[site.cell] >= 0 && t.terrain[site.cell] === LAND);
    for (const site of sites) if (site.kind === "airport") {
      const e = s.empires[s.owner[site.cell] ?? -1];
      if (e && (e.airports?.length ?? 0) < 10 && !e.airports?.includes(site.cell)) (e.airports ??= []).push(site.cell);
    }
    if (sites.some((site) => site.kind !== "airport")) s.missiles = {
      inFlight: [], craters: [], nextId: 1, lastLaunch: new Map(),
      silos: sites.filter((site) => site.kind === "silo").map((site) => ({ cell: site.cell, owner: s.owner[site.cell], next: 0 })),
      sams: sites.filter((site) => site.kind === "sam").map((site) => ({ cell: site.cell, owner: s.owner[site.cell], next: 0 })),
    };
  }
  rebuildCapitalIndex(s);
  ensure(s);
  if (t.initialOwner) initializeDemography(s);
  return s;
}

export function rebuildCapitalIndex(s: GameState) {
  s.capitalAt.fill(-1);
  s.importantAt.fill(-1);
  for (const e of s.empires) if (s.capital[e.id] >= 0 && !s.missiles?.voidCells?.has(s.capital[e.id])) s.capitalAt[s.capital[e.id]] = e.id;
  for (const e of s.empires) {
    for (const city of s.importantCities[e.id] ?? []) if (city.cell !== s.capital[e.id] && !s.missiles?.voidCells?.has(city.cell)) s.importantAt[city.cell] = e.id;
  }
}

function neighbors4(t: Terrain, c: number, out: number[]) {
  out.length = 0;
  const x = c % t.w,
    y = (c / t.w) | 0;
  if (x > 0) out.push(c - 1);
  if (x < t.w - 1) out.push(c + 1);
  if (y > 0) out.push(c - t.w);
  if (y < t.h - 1) out.push(c + t.w);
  return out;
}

export function claimDisk(s: GameState, c: number, id: number, r: number) {
  const { w } = s.t;
  const cx = c % w,
    cy = (c / w) | 0;
  const queue = [c];
  const visited = new Set<number>(queue);
  const nb: number[] = [];
  for (let k = 0; k < queue.length; k++) {
    const i = queue[k];
    if (!passable(s.t, i) || s.owner[i] >= 0) continue;
    transferPopulation(s, i, -1, id); // no-op before demography exists; keeps mid-game founders counted
    s.owner[i] = id;
    s.empires[id].cells++;
    markFlowChange(s, i);
    for (const next of neighbors4(s.t, i, nb)) {
      const dx = (next % w) - cx;
      const dy = ((next / w) | 0) - cy;
      if (dx * dx + dy * dy > r * r || visited.has(next)) continue;
      visited.add(next);
      queue.push(next);
    }
  }
}

/** A puppet belongs to its living overlord's realm; everyone else is their own realm. */
export function realmOf(s: GameState, id: number): number {
  if (id < 0 || !s.overlord?.size) return id;
  const lord = s.overlord.get(id);
  return lord !== undefined && s.empires[lord]?.alive ? lord : id;
}
/** Same country, or overlord and puppets of one realm: their land is shared ground for armies. */
export function sameRealm(s: GameState, a: number, b: number): boolean {
  if (a === b) return true;
  if (a < 0 || b < 0 || !s.overlord?.size) return false;
  return realmOf(s, a) === realmOf(s, b);
}
/** Other members of a country's realm (empty for countries without puppets or an overlord). */
export function realmPeers(s: GameState, id: number): number[] {
  if (id < 0 || !s.overlord?.size) return [];
  const root = realmOf(s, id), out: number[] = [];
  if (root !== id) out.push(root);
  for (const [p, o] of s.overlord) if (p !== id && o === root && s.empires[p]?.alive && realmOf(s, p) === root) out.push(p);
  return out;
}

export function isAllied(s: GameState, a: number, b: number) {
  return a !== b && a >= 0 && b >= 0 && s.allies.has(pairKey(a, b));
}
export function hasNAP(s: GameState, a: number, b: number) {
  return a >= 0 && b >= 0 && s.naps.has(pairKey(realmOf(s, a), realmOf(s, b)));
}
export function hasDefensivePact(s: GameState, a: number, b: number) {
  return a >= 0 && b >= 0 && s.defensivePacts.has(pairKey(realmOf(s, a), realmOf(s, b)));
}
export function isFriendly(s: GameState, a: number, b: number): boolean {
  if (a < 0 || b < 0) return false;
  return sameRealm(s, a, b) || isAllied(s, a, b) || isAllied(s, realmOf(s, a), realmOf(s, b)) || hasNAP(s, a, b) || hasDefensivePact(s, a, b);
}
export function canInvade(s: GameState, a: number, b: number): boolean {
  return a !== b && !!s.empires[a]?.alive && !!s.empires[b]?.alive && (s.truces?.get(pairKey(a, b)) ?? -1) <= s.tick && !isFriendly(s, a, b) && !sameFaction(s, a, b);
}
/** Allied ground: own realm, an ally, or an ally's puppet/overlord. Armies may march through it and missiles spare it. */
export function canTransit(s: GameState, a: number, b: number): boolean {
  if (a < 0 || b < 0) return false;
  if (sameRealm(s, a, b) || isAllied(s, a, b)) return true;
  const ra = realmOf(s, a), rb = realmOf(s, b);
  if (isAllied(s, ra, rb) || isAllied(s, a, rb) || isAllied(s, ra, b)) return true;
  // Defensive access exists only while both partners fight the same enemy.
  return hasDefensivePact(s, a, b) && s.empires.some((e) => e.alive && isAtWar(s, ra, e.id) && isAtWar(s, rb, e.id));
}
/** Open a war between two countries; the defender's allies answer a one-level call to arms. */
/** Members of the same coalition (linked through total alliances) can never fight each other. */
export function sameFaction(s: GameState, a: number, b: number): boolean {
  const fa = factionOf(s, a);
  return !!fa && fa === factionOf(s, b);
}
export function openWar(s: GameState, from: number, target: number) {
  if (!canInvade(s, from, target) || s.wars.has(pairKey(from, target))) return;
  s.wars.set(pairKey(from, target), s.tick);
  rememberWar(s, from, target);
  s.truces?.delete(pairKey(from, target));
  const text = `${s.empires[from].name} declares war on ${s.empires[target].name}`;
  msg(s, text);
  emitEvent(s, "war", "War declared", text, [from, target]);
  callToArms(s, from, target);
}

// ---- God mode: the user decides who fights and who allies ----

export function endWar(s: GameState, a: number, b: number) {
  s.wars.delete(pairKey(a, b));
  s.peaceWars?.delete(pairKey(a, b));
  if ((a === 0 && s.flow.target === b) || (b === 0 && s.flow.target === a)) s.flow.target = null;
  for (const o of s.offensives)
    if ((o.from === a && o.target === b) || (o.from === b && o.target === a)) dissolve(s, o);
  s.offensives = s.offensives.filter((o) => o.troops >= 0);
  if (s.tokens) s.tokens.divisions = s.tokens.divisions.filter((d) => s.offensives.some((o) => o.id === d.army));
  s.fleets = s.fleets.filter((f) => {
    if (!((f.empire === a && f.target === b) || (f.empire === b && f.target === a))) return true;
    const empire = s.empires[f.empire];
    if (empire.alive) {
      empire.troops = Math.min(capOf(empire), empire.troops + Math.max(0, f.troops));
      // Coins travelling with a recalled transport go back to the treasury, never vanish.
      if (f.coins) s.treasury.coins[f.empire] = (s.treasury.coins[f.empire] ?? 0) + f.coins;
    }
    f.coins = 0;
    return false;
  });
}

export const godWarLocked = (s: GameState, a: number, b: number) =>
  (s.godWarUntil?.get(pairKey(a, b)) ?? -1) > s.tick && s.empires[a]?.alive && s.empires[b]?.alive;

export function godWar(s: GameState, a: number, b: number): string {
  if (a === b || !s.empires[a]?.alive || !s.empires[b]?.alive) return "Pick two different countries";
  if (!canInvade(s, a, b)) return "End the treaty before declaring war";
  (s.godWarUntil ??= new Map()).set(pairKey(a, b), s.tick + CONFIG.godWarMinTicks);
  openWar(s, a, b);
  launch(s, a, b, s.empires[a].troops * 0.5);
  launch(s, b, a, s.empires[b].troops * 0.4);
  const msgText = `${s.empires[a].name} declares war on ${s.empires[b].name}`;
  msg(s, msgText);
  return msgText;
}

export function godPeace(s: GameState, a: number, b: number): string {
  if (a === b) return "Pick two different countries";
  if (godWarLocked(s, a, b)) return `This war can end in ${Math.ceil(((s.godWarUntil?.get(pairKey(a, b)) ?? 0) - s.tick) / CONFIG.ticksPerSec)}s`;
  endWar(s, a, b);
  const m = `${s.empires[a].name} and ${s.empires[b].name} make peace`;
  msg(s, m);
  emitEvent(s, "peace", "Peace signed", m, [a, b]);
  return m;
}

export function godAlly(s: GameState, a: number, b: number): string {
  if (a === b) return "Pick two different countries";
  if (godWarLocked(s, a, b)) return `This war can end in ${Math.ceil(((s.godWarUntil?.get(pairKey(a, b)) ?? 0) - s.tick) / CONFIG.ticksPerSec)}s`;
  endWar(s, a, b);
  s.naps.delete(pairKey(a, b));
  s.defensivePacts.delete(pairKey(a, b));
  s.allies.add(pairKey(a, b));
  const m = `${s.empires[a].name} and ${s.empires[b].name} are now allies`;
  msg(s, m);
  emitEvent(s, "treaty", "Total alliance signed", m, [a, b]);
  return m;
}

export function godBreak(s: GameState, a: number, b: number): string {
  if (sameRealm(s, a, b)) return "Puppets follow their overlord";
  s.allies.delete(pairKey(a, b));
  s.naps.delete(pairKey(a, b));
  s.defensivePacts.delete(pairKey(a, b));
  return `${s.empires[a].name} and ${s.empires[b].name} end their alliance`;
}

/** Wars currently being fought, as unique pairs. */
export function currentWars(s: GameState): [number, number][] {
  const seen = new Set<number>();
  const out: [number, number][] = [];
  for (const k of s.wars.keys()) {
    const a = Math.floor(k / 4096), b = k % 4096;
    if (!s.empires[a]?.alive || !s.empires[b]?.alive) continue;
    seen.add(k); out.push([a, b]);
  }
  for (const o of s.offensives) {
    if (o.target < 0) continue;
    const k = pairKey(o.from, o.target);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push([o.from, o.target]);
  }
  for (const f of s.fleets) {
    if (f.target === undefined || f.target < 0) continue;
    const k = pairKey(f.empire, f.target);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push([f.empire, f.target]);
  }
  return out;
}

export function currentAlliances(s: GameState): [number, number][] {
  return [...s.allies].map((k) => [Math.floor(k / 4096), k % 4096] as [number, number])
    .filter(([a, b]) => s.empires[a]?.alive && s.empires[b]?.alive);
}

function spawnAI(s: GameState, playerCell: number) {
  const { t } = s;
  const { minRegion, minDistance } = s.sc.aiSpawn;
  const big = t.continents.filter((c) => c.size >= minRegion);
  const total = big.reduce((a, c) => a + c.size, 0);
  const byCont = new Map<number, number[]>();
  for (let i = 0; i < t.w * t.h; i++) {
    if (!passable(t, i) || s.owner[i] >= 0) continue;
    const c = t.continent[i];
    if (t.continents[c].size < minRegion) continue;
    (byCont.get(c) ?? byCont.set(c, []).get(c)!).push(i);
  }
  const spawns = [playerCell];
  const ai = s.empires.filter((e) => !e.isPlayer);
  const quota = big.map((c) => ({
    c: c.id,
    q: Math.max(1, Math.round((c.size / total) * ai.length)),
  }));
  const order: number[] = [];
  while (order.length < ai.length) {
    let added = false;
    for (const q of quota)
      if (q.q > 0 && order.length < ai.length) {
        order.push(q.c);
        q.q--;
        added = true;
      }
    if (!added) for (const q of quota) q.q++;
  }
  const d2 = (a: number, b: number) =>
    ((a % t.w) - (b % t.w)) ** 2 + (((a / t.w) | 0) - ((b / t.w) | 0)) ** 2;
  ai.forEach((e, k) => {
    let pool = byCont.get(order[k]) ?? [];
    if (!pool.length) pool = [...byCont.values()].flat();
    let best = -1,
      bestD = -1;
    for (let i = 0; i < 400; i++) {
      const c = pool[(Math.random() * pool.length) | 0];
      if (c === undefined || s.owner[c] >= 0) continue;
      const md = Math.min(...spawns.map((sp) => d2(sp, c)));
      if (md > bestD) {
        bestD = md;
        best = c;
      }
    }
    if (best < 0 || bestD < minDistance * minDistance * 0.25) {
      e.alive = false;
      return;
    }
    spawns.push(best);
    claimDisk(s, best, e.id, 2);
    s.capital[e.id] = best;
    s.capitalCities[e.id] = { cell: best, name: `${e.name} capital`, x: best % t.w + 0.5, y: Math.floor(best / t.w) + 0.5 };
  });
}

export function spawnPlayer(s: GameState, c: number): string | null {
  if (s.phase !== "spawn") return null;
  if (s.t.initialOwner) {
    const selected = s.owner[c];
    if (selected < 0 || !s.empires[selected]?.alive) return "Tap a country to choose it";
    // Preserve all existing controls and combat's player-ID convention by swapping IDs once.
    if (selected !== 0) {
      const original = s.empires[0];
      s.empires[0] = s.empires[selected];
      s.empires[selected] = original;
      const cap = s.capital[0];
      s.capital[0] = s.capital[selected];
      s.capital[selected] = cap;
      const city = s.capitalCities[0];
      s.capitalCities[0] = s.capitalCities[selected];
      s.capitalCities[selected] = city;
      const important = s.importantCities[0];
      s.importantCities[0] = s.importantCities[selected];
      s.importantCities[selected] = important;
      const sw = (x: number) => (x === 0 ? selected : x === selected ? 0 : x);
      const swapPairs = (set: Set<number>) => new Set([...set].map((k) => pairKey(sw(Math.floor(k / 4096)), sw(k % 4096))));
      s.allies = swapPairs(s.allies);
      // Studio maps start with pacts too; they must follow the countries through the swap.
      s.naps = swapPairs(s.naps);
      s.defensivePacts = swapPairs(s.defensivePacts);
      if (s.cultures) {
        const c = s.cultures.core[0];
        s.cultures.core[0] = s.cultures.core[selected];
        s.cultures.core[selected] = c;
      }
      for (let i = 0; i < s.owner.length; i++) {
        if (s.owner[i] === selected) s.owner[i] = 0;
        else if (s.owner[i] === 0) s.owner[i] = selected;
      }
      // Studio silos and SAMs already exist during country selection; keep them with their country.
      const ms = s.missiles;
      if (ms) for (const site of [...(ms.silos ?? []), ...(ms.sams ?? [])]) site.owner = sw(site.owner);
    }
    s.empires.forEach((e, id) => { e.id = id; e.isPlayer = id === 0; });
    applyColonies(s);
    rebuildCapitalIndex(s);
    rebuildFlowBorder(s);
    s.phase = "play";
    startInitialWars(s);
    return null;
  }
  if (s.t.terrain[c] !== LAND) return "Tap on land to choose your spawn";
  if (onRiver(s.t, c)) return "Pick dry land for your capital";
  claimDisk(s, c, 0, 3);
  s.capital[0] = c;
  spawnAI(s, c);
  s.capitalCities[0] = { cell: c, name: "Your capital", x: c % s.t.w + 0.5, y: Math.floor(c / s.t.w) + 0.5 };
  s.importantCities = placeImportantCities(s.t.w, s.t.h, s.owner, s.empires.map((e) => e.name), s.capitalCities);
  rebuildCapitalIndex(s);
  initializeDemography(s);
  s.phase = "play";
  startInitialWars(s);
  return null;
}

/** Studio maps: colonies start as puppets of their parent (same realm, own name and colour; liberation frees them). */
export function applyColonies(s: GameState) {
  for (const d of s.sc.empires) {
    if (!d.colonyOf) continue;
    const c = s.empires.findIndex((e) => e.name === d.name), p = s.empires.findIndex((e) => e.name === d.colonyOf);
    if (c < 0 || p < 0 || c === p || !s.empires[c].alive || !s.empires[p].alive || s.overlord?.has(p)) continue;
    (s.overlord ??= new Map()).set(c, p);
    s.allies.add(pairKey(c, p));
    const e = s.empires[c];
    e.origName = e.name; e.origColor = [...e.color] as [number, number, number]; e.origAllies = [];
  }
}

function startInitialWars(s: GameState) {
  if (s.initialWarsStarted) return;
  s.initialWarsStarted = true;
  // Built-in scenarios start at peace; studio maps may set wars that are already running.
  for (const [aName, bName] of s.sc.custom ? s.sc.initialWars ?? [] : [] as [string, string][]) {
    const a = s.empires.findIndex((e) => e.name === aName);
    const b = s.empires.findIndex((e) => e.name === bName);
    if (a < 0 || b < 0 || !s.empires[a].alive || !s.empires[b].alive) continue;
    s.allies.delete(pairKey(a, b));
    if (!canInvade(s, a, b)) continue; // never force a war between allies or puppet and overlord
    launch(s, a, b, s.empires[a].troops * 0.48);
    launch(s, b, a, s.empires[b].troops * 0.42);
  }
}

/** Start a game as an observer (god mode) without controlling any country. */
export function spectate(s: GameState) {
  if (!s.empires[0]) return;
  if (s.phase === "lost") {
    for (const e of s.empires) e.isPlayer = false;
    s.spectator = true;
    s.flow.target = null;
    s.proposals?.clear();
    delete s.pendingTreaty;
    s.phase = "play";
    return;
  }
  if (s.phase !== "spawn") return;
  if (!s.t.initialOwner) {
    const land: number[] = [];
    for (let c = 0; c < s.owner.length; c++) if (passable(s.t, c)) land.push(c);
    spawnAI(s, land[(Math.random() * land.length) | 0]);
    s.empires[0].alive = false;
  }
  for (const e of s.empires) e.isPlayer = false;
  applyColonies(s);
  if (!s.demography) initializeDemography(s);
  s.spectator = true;
  s.godMode = true;
  s.phase = "play";
  startInitialWars(s);
}

function eliminate(s: GameState, id: number) {
  const e = s.empires[id];
  msg(s, `${e.name} has lost its remaining territory`);
  emitEvent(s, "capitulation", "Country defeated", `${e.name} has lost its remaining territory`, [id]);
  s.proposals?.delete(id); // a destroyed country's treaty offer dies with it
  e.alive = false;
  e.troops = 0;
  s.offensives = s.offensives.filter((o) => o.from !== id);
  for (const o of s.offensives) if (o.target === id) dissolve(s, o);
  s.offensives = s.offensives.filter((o) => o.troops >= 0);
  if (s.tokens) s.tokens.divisions = s.tokens.divisions.filter((d) => d.empire !== id && s.offensives.some((o) => o.id === d.army));
  s.fleets = s.fleets.filter((f) => f.empire !== id);
  const involves = (key: number) => Math.floor(key / 4096) === id || key % 4096 === id;
  for (const pairs of [s.wars, s.peaceWars, s.truces, s.godWarUntil, s.allies, s.naps, s.defensivePacts]) {
    if (pairs) for (const key of pairs.keys()) if (involves(key)) pairs.delete(key);
  }
  s.proposalCooldowns?.delete(id);
  if (s.flow.target === id) s.flow.target = null;
  // Recall survivors' transports and their travelling funds immediately.
  s.fleets = s.fleets.filter((f) => {
    if (f.target !== id) return true;
    const survivor = s.empires[f.empire];
    if (survivor?.alive) {
      survivor.troops = Math.min(capOf(survivor), survivor.troops + Math.max(0, f.troops));
      s.treasury.coins[f.empire] = (s.treasury.coins[f.empire] ?? 0) + (f.coins ?? 0);
    }
    return false;
  });
}

export function capture(s: GameState, c: number, f: number) {
  if (s.missiles?.voidCells?.has(c)) return;
  // Puppets fight for their overlord: land they take goes to the overlord.
  const lord = s.overlord?.get(f);
  if (lord !== undefined && s.empires[lord]?.alive) f = lord;
  if (s.blocs?.length) f = blocLandTaker(s, c, f);
  const o = s.owner[c];
  if (o === f) return;
  rememberOccupation(s, c, o, f);
  if (o >= 0) {
    const e = s.empires[o];
    const loss = e.troops / Math.max(1, e.cells) * 0.35 * biomeCombat(s, f, o, c).defenderLoss;
    e.troops -= loss;
    recordMilitaryLoss(s, o, loss, f);
    if (isAtWar(s, o, f)) displacePopulation(s, c, 2, 0.28, f);
    e.cells--;
    s.lastLost[o] = s.tick;
    if (e.cells <= 0) eliminate(s, o);
  }
  transferPopulation(s, c, o, f);
  s.owner[c] = f;
  s.empires[f].cells++;
  welcomeBack(s, c, f);
  markFlowChange(s, c);
  onWarfareCapture(s, c, f);
  if (o >= 0) { onCityCaptured(s, c, o, f); if (s.leaders) noteCapture(s, f, o, s.capitalAt[c] >= 0 || s.importantAt[c] >= 0, c); }
  const cityId = s.capitalAt[c];
  if (cityId >= 0) {
    s.siegeProgress[c] = 0;
    s.siegeAttacker[c] = -1;
    const cityName = s.capitalCities[cityId]?.name ?? "capital";
    if (f === cityId) msg(s, `${s.empires[f].name} retakes ${cityName} — recruitment and expansion restored`);
    else if (s.empires[cityId]?.alive) capitalFalls(s, cityId, f);
  }
  const importantId = s.importantAt[c];
  if (importantId >= 0) {
    s.siegeProgress[c] = 0;
    s.siegeAttacker[c] = -1;
    const cityName = s.importantCities[importantId]?.find((city) => city.cell === c)?.name ?? "important city";
    if (f === importantId) msg(s, `${s.empires[f].name} retakes ${cityName}`);
    else if (s.empires[importantId]?.alive) msg(s, `${s.empires[f].name} occupies ${cityName} — its regional strength is weakened`);
  }
}

/** Turn a cell back into unclaimed land. */
export function releaseCell(s: GameState, c: number) {
  const o = s.owner[c];
  if (o < 0) return;
  transferPopulation(s, c, o, -1);
  s.owner[c] = -1;
  const e = s.empires[o];
  e.cells--;
  if (e.cells <= 0) eliminate(s, o);
  markFlowChange(s, c);
}

/** Big countries whose capital has fallen and that lost most of their land collapse into unclaimed land once fighting there stops. */
export function collapseCheck(s: GameState) {
  const minCells = Math.max(CONFIG.collapseMinCells, s.t.landCount * CONFIG.collapseMinShare);
  for (const e of s.empires) {
    if (!e.alive) continue;
    s.peakCells[e.id] = Math.max(s.peakCells[e.id] ?? 0, e.cells);
    const peak = s.peakCells[e.id];
    if (peak < minCells || e.cells > peak * (1 - CONFIG.collapseLandShare)) continue;
    if (!capitalOccupied(s, e.id)) continue;
    if (s.tick - (s.lastLost[e.id] ?? 0) < CONFIG.collapseQuietTicks) continue;
    for (let c = 0; c < s.owner.length; c++) if (s.owner[c] === e.id) releaseCell(s, c);
    eliminate(s, e.id);
    msg(s, `${e.name} collapses — its remaining land is now unclaimed`);
  }
}

/** Bridge cells cut off from their owner's land on both ends decay to unclaimed. */
export function stepBridgeDecay(s: GameState, ticks: number) {
  const { t } = s;
  if (!t.bridge || !t.bridges?.length) return;
  const w = t.w, n = s.owner.length;
  const limit = CONFIG.bridgeDecaySeconds * CONFIG.ticksPerSec;
  for (const b of t.bridges) {
    const reached = new Set<number>();
    const queue: number[] = [];
    for (const c of b.cells) {
      const o = s.owner[c];
      if (o < 0) continue;
      const x = c % w;
      for (const m of [x > 0 ? c - 1 : -1, x < w - 1 ? c + 1 : -1, c >= w ? c - w : -1, c + w < n ? c + w : -1])
        if (m >= 0 && !t.bridge[m] && s.owner[m] === o) { reached.add(c); queue.push(c); break; }
    }
    while (queue.length) {
      const c = queue.pop()!, x = c % w;
      for (const m of [x > 0 ? c - 1 : -1, x < w - 1 ? c + 1 : -1, c >= w ? c - w : -1, c + w < n ? c + w : -1])
        if (m >= 0 && t.bridge[m] && !reached.has(m) && s.owner[m] === s.owner[c]) { reached.add(m); queue.push(m); }
    }
    for (const c of b.cells) {
      if (s.owner[c] < 0 || reached.has(c)) { s.bridgeOrphan[c] = 0; continue; }
      s.bridgeOrphan[c] = Math.min(65535, s.bridgeOrphan[c] + ticks);
      if (s.bridgeOrphan[c] >= limit) { releaseCell(s, c); s.bridgeOrphan[c] = 0; }
    }
  }
}

/** Occupation weakens the country, never transfers its remaining land. */
function capitalFalls(s: GameState, o: number, by: number) {
  msg(s, `${s.empires[by].name} occupies ${s.capitalCities[o]?.name ?? s.empires[o].name + "'s capital"} — recruitment and expansion weakened`);
  onCapitalFallen(s, o, by);
}

export function msg(s: GameState, text: string) {
  s.messages.push({ text, tick: s.tick });
  if (s.messages.length > 8) s.messages.shift();
}

// ---- Offensives ----

function dissolve(s: GameState, o: Offensive) {
  const e = s.empires[o.from];
  if (e.alive) e.troops = Math.min(capOf(e), e.troops + o.troops);
  o.troops = -1;
}

export function launch(
  s: GameState,
  from: number,
  target: number,
  troops: number,
  opts?: { origin?: number; axis?: { x: number; y: number } | null; focus?: number | undefined; sector?: number | undefined },
): Offensive | null {
  const e = s.empires[from];
  if (!e?.alive || (target >= 0 && !canInvade(s, from, target))) return null;
  troops = Math.min(troops, e.troops);
  if (troops < CONFIG.minOffensiveTroops) return null;
  if (target >= 0) openWar(s, from, target);
  if (s.combatMode === "flow") {
    if (from === 0 && e.isPlayer) s.flow.target = target;
    if (target >= 0 && !sharesBorder(s, from, target)) distantAttack(s, from, target, troops);
    return null;
  }
  // A chosen point opens (or reinforces) an independent local front; without one the whole border advances.
  // Only human players open extra fronts; bots keep one army per enemy.
  const contact = e.isPlayer && target >= 0 && opts?.sector !== undefined ? nearestContact(s, from, target, opts.sector) : -1;
  const sec = contact >= 0 ? cellXY(s, contact) : null, r = sectorRadius(s);
  const pair = (o: Offensive) => o.from === from && o.target === target;
  const ex = s.offensives.find((o) => pair(o) && (sec ? !!o.sector && Math.hypot(o.sector.x - sec.x, o.sector.y - sec.y) <= r : !o.sector));
  if (!ex && target >= 0 && !s.offensives.some(pair) && !sharesBorder(s, from, target)) {
    distantAttack(s, from, target, troops);
    return null;
  }
  e.troops -= troops;
  if (ex) {
    ex.troops += troops;
    ex.order = "advance";
    if (opts?.axis) ex.axis = opts.axis;
    if (opts?.focus !== undefined) ex.focus = cellXY(s, opts.focus);
    return ex;
  }
  const made: Offensive = {
    id: s.nextId++,
    from,
    target,
    troops,
    origin: opts?.origin ?? -1,
    axis: opts?.axis ?? null,
    focus: opts?.focus !== undefined ? cellXY(s, opts.focus) : null,
    fronts: [],
    breakthrough: 0,
    stalled: 0,
    weakTicks: 0,
    disorgUntil: 0,
    order: "advance",
    startTick: s.tick,
    ...(sec ? { sector: { ...sec, r } } : {}),
  };
  s.offensives.push(made);
  return made;
}

/** Radius of a local front, in cells; scales with the map. */
export const sectorRadius = (s: GameState) => Math.max(6, Math.round(Math.min(s.t.w, s.t.h) * 0.06));

/** Enemy border cell touching `from`'s realm that lies nearest to `cell`; -1 without contact. */
function nearestContact(s: GameState, from: number, target: number, cell: number): number {
  const w = s.t.w, x = cell % w, y = (cell / w) | 0, nb: number[] = [];
  let best = -1, bd = Infinity;
  for (let c = 0; c < s.owner.length; c++) {
    if (s.owner[c] !== target) continue;
    const d = (c % w - x) ** 2 + (((c / w) | 0) - y) ** 2;
    if (d >= bd || !passable(s.t, c)) continue;
    for (const m of neighbors4(s.t, c, nb)) if (sameRealm(s, s.owner[m], from)) { best = c; bd = d; break; }
  }
  return best;
}

const cellXY = (s: GameState, c: number) => ({ x: (c % s.t.w) + 0.5, y: ((c / s.t.w) | 0) + 0.5 });

/** Broad-front advance: every offensive pushes along the whole shared border. */
function narrow(s: GameState, o: Offensive, cells: number[]) {
  if (o.reliefCapital !== undefined && cells.length) {
    const c = o.reliefCapital;
    const distance = (cell: number) => Math.hypot(cell % s.t.w - c % s.t.w, Math.floor(cell / s.t.w) - Math.floor(c / s.t.w));
    let best = Infinity;
    for (const cell of cells) best = Math.min(best, distance(cell));
    return cells.filter((cell) => distance(cell) <= best + 4);
  }
  o.focus = null;
  const sec = o.sector;
  if (sec && cells.length) {
    const w = s.t.w, d2 = (c: number) => ((c % w) + 0.5 - sec.x) ** 2 + (((c / w) | 0) + 0.5 - sec.y) ** 2;
    let near = cells.filter((c) => d2(c) <= sec.r * sec.r);
    if (!near.length) {
      // The local line moved on: follow it to the nearest contact, or stand down when it is far away.
      let best = cells[0], bd = Infinity;
      for (const c of cells) { const d = d2(c); if (d < bd) { bd = d; best = c; } }
      if (bd > (sec.r * 3) ** 2) return [];
      sec.x = (best % w) + 0.5; sec.y = ((best / w) | 0) + 0.5;
      near = cells.filter((c) => d2(c) <= sec.r * sec.r);
    }
    let sx = 0, sy = 0;
    for (const c of near) { sx += (c % w) + 0.5; sy += ((c / w) | 0) + 0.5; }
    sec.x += (sx / near.length - sec.x) * 0.5; sec.y += (sy / near.length - sec.y) * 0.5;
    return near;
  }
  return cells;
}

/** Build one full Front covering the whole shared border with the target. */
function buildFronts(s: GameState, o: Offensive, cells: number[]): Front[] {
  const { t } = s;
  const fronts: Front[] = [];
  const nb: number[] = [];
  if (!cells.length) return fronts;
  {
    const comp = [...new Set(cells)];
    let ax = 0,
      ay = 0,
      ac = 0;
    for (const c of comp)
      for (const m of neighbors4(t, c, nb))
        if (s.owner[m] === o.from) {
          ax += (m % t.w) + 0.5;
          ay += ((m / t.w) | 0) + 0.5;
          ac++;
        }
    let sx = 0,
      sy = 0;
    for (const c of comp) {
      sx += (c % t.w) + 0.5;
      sy += ((c / t.w) | 0) + 0.5;
    }
    const cx = sx / comp.length,
      cy = sy / comp.length;
    const atkx = ac ? ax / ac : cx,
      atky = ac ? ay / ac : cy;
    let dx = o.axis?.x ?? cx - atkx,
      dy = o.axis?.y ?? cy - atky;
    const dl = Math.hypot(dx, dy);
    if (dl < 0.01) {
      dx = 1;
      dy = 0;
    } else {
      dx /= dl;
      dy /= dl;
    }
    fronts.push({
      cells: Int32Array.from(comp),
      width: comp.length,
      cx,
      cy,
      atkx,
      atky,
      dirx: dx,
      diry: dy,
      ratio: 0,
      gained: 0,
      threat: false,
      reserve: 0,
    });
  }
  return fronts;
}

/** Defender strength at a border cell: base density + reserve on the threatened front + river bonus. */
function defStrengthAt(s: GameState, o: Offensive, f: Front, c: number) {
  let base: number;
  if (o.target < 0) base = CONFIG.neutralDef;
  else {
    const d = s.empires[o.target];
    base = (d.troops * (1 - d.reserveShare)) / Math.max(1, d.cells);
  }
  let ds = base + (f.threat ? f.reserve : 0);
  // Armies holding the line against this attacker add their density.
  if (o.target >= 0)
    for (const h of s.offensives)
      if (h.order === "hold" && h.from === o.target && h.target === o.from && h.fronts.length)
        ds += h.troops / Math.max(1, h.fronts[0].width);
  if (o.target >= 0) ds *= combatMult(s, o.target, o.from); // defending marshal
  if (riverBank(s.t, c)) ds *= CONFIG.riverDefBonus; // defender holds the far bank
  ds *= warfareDefense(s, c) * legionDefense(s, c); // mountains, forts, towns, leader legions
  if (s.capitalAt[c] >= 0 || s.importantAt[c] >= 0) {
    const garrison = s.importantAt[c] >= 0 ? CONFIG.capitalGarrison * CONFIG.importantCityStrength : CONFIG.capitalGarrison;
    ds = Math.max(garrison, ds) * cityDefense(s, c);
  }
  return ds;
}

function attackStrength(s: GameState, o: Offensive, frontWidth: number, totalWidth: number) {
  const assigned = o.troops * (frontWidth / Math.max(1, totalWidth));
  return assigned / Math.max(1, frontWidth) * cityOperationsMultiplier(s, o.from, CONFIG.capitalExpansionMult) * combatMult(s, o.from, o.target);
}

/** Assign the defender's reserve to its most threatened front. */
function assignReserves(s: GameState) {
  const E = s.empires;
  for (const o of s.offensives)
    for (const f of o.fronts) {
      f.threat = false;
      f.reserve = 0;
    }
  for (const d of E) {
    if (!d.alive || d.cells <= 0) continue;
    let best: Front | null = null,
      bestT = 0;
    for (const o of s.offensives)
      if (o.target === d.id && o.troops > bestT) {
        bestT = o.troops;
        best = o.fronts.reduce((a, b) => (a.width >= b.width ? a : b), o.fronts[0]);
      }
    if (best && bestT > 0) {
      best.threat = true;
      best.reserve = (d.troops * d.reserveShare) / Math.max(1, best.width);
    }
  }
}

function processOffensives(s: GameState) {
  const { t, owner } = s;
  const ownerAtStart = new Int16Array(owner);
  const E = s.empires;
  const N = E.length;
  const offs = s.offensives;
  // Flat lookup (attacker, target+1) -> offensive index; avoids Map hashing per cell.
  const lut = new Int32Array(N * (N + 1)).fill(-1);
  // Several fronts may share one (attacker, target) pair: chain them.
  const chain = new Int32Array(offs.length).fill(-1);
  offs.forEach((o, i) => { if (o.from >= 0 && o.from < N) { const k = o.from * (N + 1) + o.target + 1; chain[i] = lut[k]; lut[k] = i; } });
  const cands: number[][] = offs.map(() => []);
  const nb: number[] = [];
  // Puppets and overlords fight from each other's borders as one realm.
  const peers = s.overlord?.size ? E.map((e) => realmPeers(s, e.id)) : null;
  if (offs.length) {
    const W = t.w, H = t.h;
    for (let c = 0; c < W * H; c++) {
      const tg = ownerAtStart[c];
      // Quick reject: all four neighbours share this cell's owner (interior cell).
      const x = c % W;
      if (
        (x === 0 || ownerAtStart[c - 1] === tg) &&
        (x === W - 1 || ownerAtStart[c + 1] === tg) &&
        (c < W || ownerAtStart[c - W] === tg) &&
        (c >= W * (H - 1) || ownerAtStart[c + W] === tg)
      ) continue;
      if (!passable(t, c)) continue;
      for (const m of neighbors4(t, c, nb)) {
        const f = ownerAtStart[m];
        if (f < 0 || f === tg) continue;
        for (let i = lut[f * (N + 1) + tg + 1]; i >= 0; i = chain[i]) cands[i].push(c);
        if (peers) for (const p of peers[f] ?? []) {
          if (p !== f) for (let j = lut[p * (N + 1) + tg + 1]; j >= 0; j = chain[j]) cands[j].push(c);
        }
      }
    }
  }
  for (let i = 0; i < offs.length; i++) {
    const o = offs[i];
    if (o.target >= 0 && !canInvade(s, o.from, o.target)) { dissolve(s, o); continue; }
    o.fronts = buildFronts(s, o, narrow(s, o, cands[i]));
    for (const f of o.fronts) f.gained = 0;
    // The spearhead point rides forward with the widest front.
    if (o.focus && o.fronts.length) {
      const f = o.fronts.reduce((a, b) => (a.width >= b.width ? a : b));
      o.focus = { x: f.cx + f.dirx, y: f.cy + f.diry };
    }
  }
  assignReserves(s);

  for (let i = 0; i < offs.length; i++) {
    const o = offs[i];
    if (!E[o.from].alive) {
      o.troops = -1;
      continue;
    }
    if (!o.fronts.length) {
      dissolve(s, o);
      continue;
    }
    if (o.order === "hold") {
      o.stalled = 0;
      o.weakTicks = 0;
      continue;
    }
    const totalWidth = o.fronts.reduce((a, f) => a + f.width, 0);
    const startTroops = o.troops;
    let remaining = startTroops;
    let anyRatio = 0;
    let advanced = false;
    const planned: { cell: number; cost: number; front: Front }[] = [];
    const openLand = o.target < 0;
    const openCandidates: { cell: number; front: Front }[] = [];
    const warCandidates: { cell: number; front: Front }[] = [];
    for (const f of o.fronts) {
      const climate = biomeCombat(s, o.from, o.target, f.cells[0] ?? o.origin);
      const atk = attackStrength(s, o, f.width, totalWidth) * climate.attack * armsMultiplier(s, o.from);
      let dsum = 0;
      for (const c of f.cells) dsum += defStrengthAt(s, o, f, c);
      const def = dsum / f.width * climate.defense * (o.target >= 0 ? armsMultiplier(s, o.target) : 1);
      f.ratio = atk / Math.max(0.01, def);
      anyRatio = Math.max(anyRatio, f.ratio);
      // An army with a clear numbers lead (CONFIG.advanceTroopLead) always advances.
      const outnumbers = !openLand && o.troops - (E[o.target]?.troops ?? 0) > CONFIG.advanceTroopLead;
      if (!openLand && !outnumbers) {
        // Probabilistic assault: the bigger army wins ~90% of assaults, and
        // the empire with more land gets an extra edge (deeper reserves).
        const from = E[o.from];
        const to = E[o.target];
        const landSum = Math.max(1, from.cells + to.cells);
        const landEdge = ((from.cells - to.cells) / landSum) * CONFIG.landSizeBonus;
        const winChance = clamp(
          (atk >= def ? CONFIG.biggerArmyWinChance : 1 - CONFIG.biggerArmyWinChance) + landEdge,
          0.05,
          0.95,
        );
        if (Math.random() > winChance) {
          continue; // assault repelled: front stalls and attrition applies below
        }
      }
      if (f.ratio < CONFIG.stallRatio && !outnumbers) {
        continue;
      }
      advanced = true;
      if (f.ratio >= CONFIG.breakthroughRatio) o.breakthrough = CONFIG.pulseTicks;
      // Both open land and enemy territory are drawn randomly from the whole
      // reachable border below, not one guaranteed advance per disconnected
      // front (which creates radial spokes).
      const pool = openLand ? openCandidates : warCandidates;
      for (const cell of f.cells) pool.push({ cell, front: f });
    }
    // Same random rule for war as for expansion: try to take a random share
    // of the entire reachable border, with repeated draws allowed so the
    // advance is uneven. Breakthroughs widen the share.
    const pool = openLand ? openCandidates : warCandidates;
    if (pool.length) {
      const rawShare = openLand
        ? o.breakthrough > 0 ? 0.5 : 0.35
        : o.breakthrough > 0 ? CONFIG.warBreakShare : CONFIG.warShare;
      const share = rawShare * cityOperationsMultiplier(s, o.from, CONFIG.capitalExpansionMult) * fuelMultiplier(s, o.from);
      const maxCaptures = Math.min(
        Math.floor(remaining / (openLand ? CONFIG.neutralDef : 1)),
        Math.max(1, Math.round(pool.length * share)),
      );
      if (!openLand) {
        // Wars advance as a line: favor cells the attacker already flanks, so
        // the front grinds forward instead of spiking deep into the country.
        const flanked = pool.filter((p) => friendlyNeighbors(s, o.from, p.cell) >= 2);
        if (flanked.length >= maxCaptures) {
          pool.length = 0;
          pool.push(...flanked);
        }
      }
      const selected = new Set<number>();
      for (let attempt = 0; attempt < maxCaptures * 2 && selected.size < maxCaptures; attempt++) {
        const candidate = pool[Math.floor(Math.random() * pool.length)];
        if (!candidate || selected.has(candidate.cell)) continue;
        const { cell, front } = candidate;
        if (ownerAtStart[cell] !== o.target) continue;
        const cost = defStrengthAt(s, o, front, cell) * biomeCombat(s, o.from, o.target, cell).attrition * (openLand ? 1 : CONFIG.warCostMult) / (t.bridge?.[cell] ? CONFIG.bridgeCaptureBonus : 1);
        const strength = attackStrength(s, o, front.width, totalWidth);
        if (!canTakeCity(s, cell, o.from, strength, cost / CONFIG.warCostMult)) continue;
        if (remaining < cost) break;
        selected.add(cell);
        remaining -= cost;
        planned.push({ cell, cost, front });
      }
    }
    o.stalled = advanced ? 0 : o.stalled + 1;
    for (const plan of planned) {
      if (owner[plan.cell] !== o.target) continue;
      o.troops -= plan.cost;
      if (o.target >= 0) recordMilitaryLoss(s, o.from, plan.cost, o.target);
      capture(s, plan.cell, o.from);
      plan.front.gained++;
    }
    // Attrition for stalled attacks
    if (o.stalled > 0) {
      const loss = o.troops * CONFIG.attritionPerTick * biomeCombat(s, o.from, o.target, o.fronts[0]?.cells[0] ?? o.origin).attrition;
      o.troops -= loss; recordMilitaryLoss(s, o.from, loss);
    }
    // AI retreat from hopeless fronts
    if (!E[o.from].isPlayer && anyRatio < CONFIG.retreatRatio) {
      if (++o.weakTicks >= CONFIG.aiRetreatTicks) dissolve(s, o);
    } else o.weakTicks = 0;
  }
  s.offensives = offs.filter((o) => o.troops >= CONFIG.minOffensiveTroops);
  for (const o of s.offensives) if (o.breakthrough > 0) o.breakthrough--;
}

function friendlyNeighbors(s: GameState, id: number, c: number) {
  const { t } = s;
  const x = c % t.w,
    y = (c / t.w) | 0;
  let n = 0;
  if (x > 0 && s.owner[c - 1] === id) n++;
  if (x < t.w - 1 && s.owner[c + 1] === id) n++;
  if (y > 0 && s.owner[c - t.w] === id) n++;
  if (y < t.h - 1 && s.owner[c + t.w] === id) n++;
  return n;
}

/** Flip speckle after captures: isolated cells fully surrounded by one owner,
 *  and single-cell salients with no support. Borders stay clean lines. */
function cleanupPass(s: GameState, islandsAtWar = false) {
  const { t, owner } = s;
  if (!s.flow.ready) rebuildFlowBorder(s);
  const list = s.flow.border, count = s.flow.count;
  const flips: number[] = [];
  const targets: number[] = [];
  const nb: number[] = [];
  let busy: Set<number> | null = null;
  const isBusy = (c: number) => {
    if (!busy) {
      busy = new Set<number>();
      for (const off of s.offensives) if (off.troops > 0 && off.origin >= 0 && owner[off.origin] === off.from) busy.add(off.origin);
      for (const d of s.tokens?.divisions ?? []) if (owner[d.cell] === d.empire) busy.add(d.cell);
    }
    return busy.has(c);
  };
  for (let i = 0; i < count; i++) {
    const c = list[i];
    const o = owner[c];
    if (o < 0) continue;
    // The rule only absorbs cells with zero friendly neighbours. Reject the
    // vast interior directly, without building neighbour lists or checking cities.
    const x = c % t.w;
    if ((x > 0 && owner[c - 1] === o) || (x < t.w - 1 && owner[c + 1] === o) ||
        (c >= t.w && owner[c - t.w] === o) || (c + t.w < owner.length && owner[c + t.w] === o)) continue;
    if (s.capitalAt[c] >= 0 || s.importantAt[c] >= 0) continue; // cities require a siege, never a cleanup flip
    if (isBusy(c)) continue;
    let same = 0;
    let fid = -2,
      fcnt = 0,
      total = 0,
      multi = false;
    for (const m of neighbors4(t, c, nb)) {
      const f = owner[m];
      total++;
      if (f === o) same++;
      else if (f >= 0) {
        if (fid === -2) {
          fid = f;
          fcnt = 1;
        } else if (f === fid) fcnt++;
        else multi = true;
      }
    }
    if (same > 0 || fid < 0) continue;
    if (islandsAtWar) {
      // Divisions mode: only swallow lone cells ringed by a country they are at war with.
      if (fcnt === total && isAtWar(s, o, fid)) { flips.push(c); targets.push(fid); }
    } else if (fcnt === total) {
      flips.push(c);
      targets.push(fid); // fully surrounded island
    } else if (!multi && fcnt >= 3 && s.empires[o].cells > 3 && s.capital[o] !== c) {
      flips.push(c);
      targets.push(fid); // unsupported salient
    }
  }
  for (let k = 0; k < flips.length; k++)
    if (owner[flips[k]] >= 0 && owner[flips[k]] !== targets[k]) capture(s, flips[k], targets[k]);
}


// ---- Naval transport ----

class MinHeap {
  private k: number[] = [];
  private v: number[] = [];
  get size() {
    return this.k.length;
  }
  push(key: number, val: number) {
    const k = this.k,
      v = this.v;
    let i = k.length;
    k.push(key);
    v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= key) break;
      k[i] = k[p];
      v[i] = v[p];
      i = p;
    }
    k[i] = key;
    v[i] = val;
  }
  pop(): number {
    const k = this.k,
      v = this.v;
    const top = v[0];
    const lk = k.pop(),
      lv = v.pop();
    if (lk === undefined || lv === undefined) return top;
    if (k.length) {
      let i = 0;
      for (;;) {
        let m = i * 2 + 1;
        if (m >= k.length) break;
        if (m + 1 < k.length && k[m + 1] < k[m]) m++;
        if (k[m] >= lk) break;
        k[i] = k[m];
        v[i] = v[m];
        i = m;
      }
      k[i] = lk;
      v[i] = lv;
    }
    return top;
  }
}

/** A* across water cells only. Returns the full path, or null if unreachable. */
export function seaPath(s: GameState, from: number, to: number): Int32Array | null {
  const { t } = s;
  const n = t.w * t.h;
  const g = new Float32Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const h = (c: number) =>
    Math.abs((c % t.w) - (to % t.w)) + Math.abs(((c / t.w) | 0) - ((to / t.w) | 0));
  const heap = new MinHeap();
  g[from] = 0;
  heap.push(h(from), from);
  const nb: number[] = [];
  while (heap.size) {
    const c = heap.pop();
    if (c === to) {
      const path: number[] = [];
      for (let x = to; x >= 0; x = prev[x]) path.push(x);
      return Int32Array.from(path.reverse());
    }
    if (closed[c]) continue;
    closed[c] = 1;
    for (const m of neighbors4(t, c, nb)) {
      if (closed[m] || (t.terrain[m] === LAND && !t.bridge?.[m])) continue;
      const ng = g[c] + 1;
      if (ng < g[m]) {
        g[m] = ng;
        prev[m] = c;
        heap.push(ng + h(m), m);
      }
    }
  }
  return null;
}

function waterExits(t: Terrain, c: number): number[] {
  const x = c % t.w,
    y = (c / t.w) | 0;
  const out: number[] = [];
  if (x > 0 && (t.terrain[c - 1] !== LAND || t.bridge?.[c - 1])) out.push(c - 1);
  if (x < t.w - 1 && (t.terrain[c + 1] !== LAND || t.bridge?.[c + 1])) out.push(c + 1);
  if (y > 0 && (t.terrain[c - t.w] !== LAND || t.bridge?.[c - t.w])) out.push(c - t.w);
  if (y < t.h - 1 && (t.terrain[c + t.w] !== LAND || t.bridge?.[c + t.w])) out.push(c + t.w);
  return out;
}

/** Nearest passable shore cell on the same landmass as c (BFS over land). */
function nearestShore(s: GameState, c: number): number {
  const { t } = s;
  if (!passable(t, c)) return -1;
  const st = ++s.stampN;
  const q = [c];
  s.stamp[c] = st;
  const nb: number[] = [];
  const owner = s.owner[c];
  for (let k = 0; k < q.length; k++) {
    const x = q[k];
    if (t.shore[x]) return x;
    for (const m of neighbors4(t, x, nb))
      if (passable(t, m) && s.owner[m] === owner && s.stamp[m] !== st) {
        s.stamp[m] = st;
        q.push(m);
      }
  }
  return -1;
}

/** A* over water from the port's sea exits to any sea cell touching the landing shore. */
/** Pre-build the sea-area labels so the first naval decision in play does not pay for it. */
export function warmSeaRoutes(t: Terrain) { seaBodyLabels(t); }

/** Connected sea areas (ships sail under bridges), labelled once per terrain grid. */
const seaBodies = new WeakMap<Uint8Array, Int32Array>();
function seaBodyLabels(t: Terrain): Int32Array {
  const hit = seaBodies.get(t.terrain);
  if (hit && hit.length === t.w * t.h) return hit;
  const n = t.w * t.h, label = new Int32Array(n).fill(-1), queue = new Int32Array(n);
  const sail = (c: number) => t.terrain[c] !== LAND || Boolean(t.bridge?.[c]);
  let id = 0;
  for (let c0 = 0; c0 < n; c0++) {
    if (label[c0] >= 0 || !sail(c0)) continue;
    let head = 0, tail = 0;
    queue[tail++] = c0; label[c0] = id;
    while (head < tail) {
      const c = queue[head++], x = c % t.w;
      const visit = (m: number) => { if (label[m] < 0 && sail(m)) { label[m] = id; queue[tail++] = m; } };
      if (x > 0) visit(c - 1);
      if (x < t.w - 1) visit(c + 1);
      if (c >= t.w) visit(c - t.w);
      if (c + t.w < n) visit(c + t.w);
    }
    id++;
  }
  seaBodies.set(t.terrain, label);
  return label;
}

// Reusable sea-route scratch (generation stamps instead of allocating and filling
// three full-map arrays per search); results are identical.
let seaStamp = new Uint32Array(0), seaG = new Float32Array(0), seaPrev = new Int32Array(0), seaClosed = new Uint32Array(0), seaGen = 0;

function seaRoute(s: GameState, port: number, landing: number): Int32Array | null {
  const { t } = s;
  const n = t.w * t.h;
  const goal = new Set(waterExits(t, landing));
  const starts = waterExits(t, port);
  if (!goal.size || !starts.length) return null;
  // Different seas never connect: the full search would explore the whole sea and fail.
  const bodies = seaBodyLabels(t);
  if (!starts.some((c) => [...goal].some((g) => bodies[g] === bodies[c]))) return null;
  const tx = landing % t.w,
    ty = (landing / t.w) | 0;
  const h = (c: number) => Math.abs((c % t.w) - tx) + Math.abs(((c / t.w) | 0) - ty);
  if (seaStamp.length !== n) { seaStamp = new Uint32Array(n); seaG = new Float32Array(n); seaPrev = new Int32Array(n); seaClosed = new Uint32Array(n); seaGen = 0; }
  if (++seaGen >= 0xffffffff) { seaStamp.fill(0); seaClosed.fill(0); seaGen = 1; }
  const gen = seaGen, stamp = seaStamp, g = seaG, prev = seaPrev, closed = seaClosed;
  const gOf = (c: number) => (stamp[c] === gen ? g[c] : Infinity);
  const heap = new MinHeap();
  for (const c of starts) {
    if (stamp[c] !== gen) { stamp[c] = gen; prev[c] = -1; }
    g[c] = 0;
    heap.push(h(c), c);
  }
  const nb: number[] = [];
  while (heap.size) {
    const c = heap.pop();
    if (closed[c] === gen) continue;
    if (goal.has(c)) {
      const path: number[] = [];
      for (let x = c; x >= 0; x = stamp[x] === gen ? prev[x] : -1) path.push(x);
      return Int32Array.from(path.reverse());
    }
    closed[c] = gen;
    for (const m of neighbors4(t, c, nb)) {
      if (closed[m] === gen || (t.terrain[m] === LAND && !t.bridge?.[m])) continue;
      const ng = gOf(c) + 1;
      if (ng < gOf(m)) {
        if (stamp[m] !== gen) stamp[m] = gen;
        g[m] = ng;
        prev[m] = c;
        heap.push(ng + h(m), m);
      }
    }
  }
  return null;
}

/** Send a ship to the land at cell c. Returns an error message or null. */
/** `ports` may list this country's coastal cells in map order (saves a map scan per call). */
/** `multi` lets several convoys sail against one country as long as their beaches are apart. */
export function overseasAttack(s: GameState, id: number, c: number, troops: number, ports?: readonly number[], multi = false): string | null {
  const { t } = s;
  const e = s.empires[id];
  const landing = nearestShore(s, c);
  if (landing < 0) return "No sea route";
  const tgt = s.owner[landing];
  if (tgt === id) return "That shore is already yours";
  if (tgt >= 0 && !canInvade(s, id, tgt)) return "End the treaty before attacking";
  const region = t.continent[landing];
  const apart = sectorRadius(s);
  if (s.fleets.some((f) => f.empire === id && f.target === tgt && (!multi || Math.hypot((f.landing % t.w) - (landing % t.w), ((f.landing / t.w) | 0) - ((landing / t.w) | 0)) <= apart)))
    return "A ship is already sailing there";
  troops = Math.min(troops, e.troops);
  if (troops < CONFIG.minOffensiveTroops) return "No troops to send";
  // Nearest owned coastal cell to the target shore.
  const lx = landing % t.w,
    ly = (landing / t.w) | 0;
  let port = -1,
    bd = Infinity;
  const consider = (i: number) => {
    const d = ((i % t.w) - lx) ** 2 + (((i / t.w) | 0) - ly) ** 2;
    if (d < bd) {
      bd = d;
      port = i;
    }
  };
  if (ports) for (const i of ports) consider(i);
  else for (let i = 0; i < t.w * t.h; i++) if (s.owner[i] === id && t.shore[i]) consider(i);
  if (port < 0) return "No sea route";
  const path = seaRoute(s, port, landing);
  if (!path) return "No sea route";
  if (tgt >= 0) openWar(s, id, tgt);
  e.troops -= troops;
  s.fleets.push({ id: s.nextId++, empire: id, troops, landing, region, port, path, pos: 0, wait: 0, target: tgt, mode: "sea" });
  return null;
}

function sharesBorder(s: GameState, from: number, target: number): boolean {
  const nb: number[] = [];
  for (let c = 0; c < s.owner.length; c++) {
    if (!sameRealm(s, s.owner[c], from) || !passable(s.t, c)) continue;
    for (const m of neighbors4(s.t, c, nb)) if (s.owner[m] === target && passable(s.t, m)) return true;
  }
  return false;
}

/** Multi-source land BFS: transit is allowed, but never changes third-party ownership. */
export function landRoute(s: GameState, from: number, target: number): Int32Array | null {
  const previous = new Int32Array(s.owner.length).fill(-2);
  const queue = new Int32Array(s.owner.length);
  let head = 0, tail = 0;
  const nb: number[] = [];
  for (let c = 0; c < s.owner.length; c++) {
    if (s.owner[c] !== from || !passable(s.t, c)) continue;
    previous[c] = -1;
    queue[tail++] = c;
  }
  while (head < tail) {
    const c = queue[head++];
    if (s.owner[c] === target) {
      const path: number[] = [];
      for (let p = c; p >= 0; p = previous[p]) path.push(p);
      return Int32Array.from(path.reverse());
    }
    for (const m of neighbors4(s.t, c, nb)) {
      if (previous[m] !== -2 || !passable(s.t, m)) continue;
      const o = s.owner[m];
      // Never march through a third country we are not at war with and have no access to.
      if (o >= 0 && o !== from && o !== target && !canTransit(s, from, o) && !isAtWar(s, from, o)) continue;
      previous[m] = c;
      queue[tail++] = m;
    }
  }
  return null;
}

export function distantAttack(s: GameState, from: number, target: number, troops: number): string | null {
  const empire = s.empires[from];
  if (!empire?.alive || !s.empires[target]?.alive || from === target) return "That country is unavailable";
  if (!canInvade(s, from, target)) return "End the treaty before attacking";
  troops = Math.min(troops, empire.troops);
  if (troops < CONFIG.minOffensiveTroops) return "No troops to send";
  const traveling = s.fleets.find((f) => f.empire === from && f.target === target);
  if (traveling) return "Troops are already traveling there";
  openWar(s, from, target);
  // 1) Prefer a direct sea route from our own coast.
  const coasts: number[] = [], ports: number[] = [];
  for (let c = 0; c < s.owner.length; c++) {
    if (!s.t.shore[c]) continue;
    if (s.owner[c] === target && passable(s.t, c)) coasts.push(c);
    else if (s.owner[c] === from) ports.push(c);
  }
  const origin = s.capital[from];
  coasts.sort((a, b) => Math.abs(a % s.t.w - origin % s.t.w) + Math.abs(Math.floor(a / s.t.w) - Math.floor(origin / s.t.w))
    - Math.abs(b % s.t.w - origin % s.t.w) - Math.abs(Math.floor(b / s.t.w) - Math.floor(origin / s.t.w)));
  for (let k = 0; k < Math.min(12, coasts.length); k++) {
    const c = coasts[Math.floor(k * coasts.length / Math.min(12, coasts.length))];
    if (overseasAttack(s, from, c, troops, ports) === null) return null;
  }
  // 2) Landlocked or cut off: march overland to a transit ally's port and embark there.
  const viaAlly = alliedPortRoute(s, from, target);
  if (viaAlly) {
    empire.troops -= troops;
    s.fleets.push({ id: s.nextId++, empire: from, target, mode: "land", troops, landing: viaAlly.landing,
      region: viaAlly.region, port: viaAlly.port, path: viaAlly.path, pos: 0, wait: 0, embarkIndex: viaAlly.embarkIndex });
    if (from === 0) msg(s, `Troops march to embark at ${s.empires[viaAlly.ally].name}'s port`);
    return null;
  }
  // 3) Last resort: an overland column, slowed inside countries without transit access.
  const path = landRoute(s, from, target);
  if (path) {
    const landing = path[path.length - 1];
    empire.troops -= troops;
    s.fleets.push({ id: s.nextId++, empire: from, target, mode: "land", troops, landing,
      region: s.t.continent[landing], port: path[0], path, pos: 0, wait: 0 });
    if (from === 0) msg(s, "Army marches overland");
    return null;
  }
  return "No reachable land or sea route";
}

/** Route over land through transit-friendly territory to an ally's port, then by sea to the target shore. */
function alliedPortRoute(s: GameState, from: number, target: number): { path: Int32Array; embarkIndex: number; landing: number; region: number; port: number; ally: number } | null {
  const { t } = s;
  const ports = new Set<number>();
  for (let c = 0; c < s.owner.length; c++) {
    const o = s.owner[c];
    if (o < 0 || o === from || !t.shore[c] || !passable(t, c) || !canTransit(s, from, o)) continue;
    ports.add(c);
  }
  if (!ports.size) return null;
  // One transit-only land BFS from our land; stop at the first reachable friendly port.
  const previous = new Int32Array(s.owner.length).fill(-2);
  const queue = new Int32Array(s.owner.length);
  let head = 0, tail = 0;
  const nb: number[] = [];
  for (let c = 0; c < s.owner.length; c++) {
    if (s.owner[c] !== from || !passable(s.t, c)) continue;
    previous[c] = -1;
    queue[tail++] = c;
  }
  let port = -1;
  while (head < tail) {
    const c = queue[head++];
    if (ports.has(c)) { port = c; break; }
    for (const m of neighbors4(t, c, nb)) {
      if (previous[m] !== -2 || !passable(t, m)) continue;
      const o = s.owner[m];
      if (o !== from && (o < 0 || !canTransit(s, from, o))) continue;
      previous[m] = c;
      queue[tail++] = m;
    }
  }
  if (port < 0) return null;
  // Nearest target shore to that port, then a sea path from the port.
  const px = port % t.w, py = (port / t.w) | 0;
  let landing = -1, bd = Infinity;
  for (let c = 0; c < s.owner.length; c++) {
    if (s.owner[c] !== target || !t.shore[c] || !passable(t, c)) continue;
    const d = ((c % t.w) - px) ** 2 + (((c / t.w) | 0) - py) ** 2;
    if (d < bd) { bd = d; landing = c; }
  }
  if (landing < 0) return null;
  const sea = seaRoute(s, port, landing);
  if (!sea) return null;
  const land: number[] = [];
  for (let p = port; p >= 0; p = previous[p]) land.push(p);
  land.reverse();
  return { path: Int32Array.from([...land, ...sea.slice(1)]), embarkIndex: land.length - 1, landing, region: t.continent[landing], port, ally: s.owner[port] };
}

/** Player troops not held in reserve. */
export function available(s: GameState) {
  const e = s.empires[0];
  if (!e) return 0;
  return e.troops * (1 - e.reserveShare);
}

export function setReserve(s: GameState, share: number, id = 0) {
  const e = s.empires[id];
  if (!e) return;
  e.reserveShare = Math.max(0, Math.min(CONFIG.maxReserve, share));
}

/** Set the axis of advance on one of the player's offensives. */
export function setAxis(s: GameState, id: number, x: number, y: number) {
  const o = s.offensives.find((q) => q.id === id && q.from === 0);
  const l = Math.hypot(x, y);
  if (o && l > 0.5) o.axis = { x: x / l, y: y / l };
}

/** Land a fleet: contest the landing cell where landing strength beats local defense. */
function landFleet(s: GameState, f: Fleet) {
  const { t } = s;
  const id = f.empire;
  const e = s.empires[id];
  if (!e?.alive) { f.troops = -1; return; }
  // Homebound columns never fight: troops and coins return to the reserve.
  if (f.homebound) {
    e.troops = Math.min(capOf(e), e.troops + Math.max(0, f.troops));
    if (f.coins) s.treasury.coins[id] = (s.treasury.coins[id] ?? 0) + f.coins;
    f.coins = 0;
    f.troops = -1;
    if (id === 0 && e.isPlayer) msg(s, "Expedition returned home and disbanded");
    return;
  }
  const target = f.target ?? s.owner[f.landing];
  if (f.coins) {
    if (target >= 0 && s.empires[target]?.alive && isAtWar(s, id, target)) s.treasury.attack.set(target + id * 4096, (s.treasury.attack.get(target + id * 4096) ?? 0) + f.coins);
    else s.treasury.coins[id] = (s.treasury.coins[id] ?? 0) + f.coins;
    f.coins = 0;
  }
  if (target === id || (target >= 0 && (!isAtWar(s, id, target) || s.owner[f.landing] !== target))) {
    e.troops = Math.min(capOf(e), e.troops + f.troops);
    return;
  }
  const strength = f.troops;
  let left = f.troops;
  let took = 0;
  let landedCell = f.landing;
  // Mixed allied-port routes report land at arrival, but still made a sea voyage.
  const seaborne = f.mode === "sea" || f.embarkIndex !== undefined;
  const candidates = [f.landing];
  if (seaborne) {
    const lx = f.landing % t.w, ly = (f.landing / t.w) | 0;
    const r = Math.floor(CONFIG.beachheadSize / 2);
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (dx === 0 && dy === 0) continue;
      const x = lx + dx, y = ly + dy;
      if (x >= 0 && y >= 0 && x < t.w && y < t.h) candidates.push(y * t.w + x);
    }
  } else if (s.capitalAt[f.landing] >= 0 || s.importantAt[f.landing] >= 0) {
    const lx = f.landing % t.w, ly = (f.landing / t.w) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = lx + dx, y = ly + dy;
      if (x >= 0 && y >= 0 && x < t.w && y < t.h) candidates.push(y * t.w + x);
    }
  }
  for (const c of candidates) {
    if (!passable(t, c) || t.continent[c] !== f.region || s.owner[c] !== target) continue;
    const o = s.owner[c];
    let def =
      o < 0
        ? CONFIG.neutralDef
        : (s.empires[o].troops * (1 - s.empires[o].reserveShare)) / Math.max(1, s.empires[o].cells);
    if (s.capitalAt[c] >= 0 || s.importantAt[c] >= 0) {
      const garrison = s.importantAt[c] >= 0 ? CONFIG.capitalGarrison * CONFIG.importantCityStrength : CONFIG.capitalGarrison;
      def = Math.max(garrison, def) * cityDefense(s, c);
      if (!canTakeCity(s, c, id, strength, def)) continue;
    }
    if (strength <= def || left < def) continue;
    const climate = biomeCombat(s, id, o, c);
    def *= climate.defense * climate.attrition;
    if (strength * climate.attack <= def || left < def) continue;
    left -= def;
    if (o >= 0) recordMilitaryLoss(s, id, def, o);
    capture(s, c, id);
    if (took === 0) landedCell = c;
    took++;
    if (!seaborne) break;
  }
  e.troops = Math.min(capOf(e), e.troops + left);
  if (took > 0) {
    if (s.combatMode === "flow") {
      if (id === 0 && e.isPlayer) s.flow.target = target;
      if (id === 0) msg(s, seaborne ? `Landed — beachhead of ${took} cells` : "Landed at coast");
      return;
    }
    // Fronts: every landing fights as its own local front instead of merging into the land war.
    const offensive = launch(s, id, target, left, { origin: landedCell, sector: landedCell }) ?? s.offensives.find((o) => o.from === id && o.target === target);
    if (offensive) {
      offensive.disorgUntil = s.tick + 10;
      if (seaborne) {
        offensive.beachhead = true;
        offensive.port = f.port;
        if (s.combatMode === "tokens" && s.tokens) {
          const bases = (s.tokens.bases ??= []);
          if (!bases.some((b) => b.cell === landedCell)) bases.push({ cell: landedCell, empire: id, name: "Beachhead", reserve: 0, kind: "beachhead" });
          delete s.tokens.supply;
        }
      }
    }
    if (id === 0) msg(s, seaborne ? `Landed — beachhead of ${took} cells` : "Landed at coast");
  } else if (id === 0) msg(s, "Landing repelled — troops stay as defenders");
}

/** Abort an expedition: retrace the travelled path back to home soil, then disband into the reserve. */
export function turnHome(s: GameState, f: Fleet, why: string) {
  if (f.homebound) return;
  const back = Array.from(f.path.slice(0, f.pos + 1)).reverse();
  // Sea legs come first on the way back; keep the mode in step with terrain.
  if (f.embarkIndex !== undefined) f.embarkIndex = Math.max(0, f.pos - f.embarkIndex);
  f.path = Int32Array.from(back);
  f.pos = 0; f.wait = 0;
  f.homebound = true;
  delete f.target; // no phantom war or "already traveling" lockout while retreating
  f.landing = back[back.length - 1];
  if (f.empire === 0 && s.empires[0]?.isPlayer) msg(s, `${why} — troops turn home`);
}

/** True when a marcher on this land cell is outside friendly or target territory. */
function inNeutralLand(s: GameState, f: Fleet, cell: number) {
  if (s.t.terrain[cell] !== LAND) return false;
  const o = s.owner[cell];
  return o !== f.empire && o !== f.target && !canTransit(s, f.empire, o);
}

/** Why the column must abort, if its route has become unusable. */
function routeRevoked(s: GameState, f: Fleet): string | null {
  if (f.homebound) return null;
  const next = f.path[Math.min(f.path.length - 1, f.pos + 1)];
  const o = s.owner[next];
  if (f.embarkIndex !== undefined) {
    if (f.pos >= f.embarkIndex) return null; // already at sea
    const port = s.owner[f.port];
    if (port !== f.empire && !canTransit(s, f.empire, port)) return "The embarkation port is no longer open";
    if (s.t.terrain[next] === LAND && o !== f.empire && !canTransit(s, f.empire, o)) return "Transit access was revoked";
    return null;
  }
  // Neutral overland marches stay legal; only a new war with the land being crossed blocks them.
  if (f.mode === "land" && o >= 0 && o !== f.empire && o !== f.target && isAtWar(s, f.empire, o)) return `${s.empires[o].name} blocks the march`;
  return null;
}

function fleetTick(s: GameState, f: Fleet) {
  if (!s.empires[f.empire]?.alive) { f.troops = -1; return; }
  // Spend at most one tick across cells. Recheck access at EVERY step, including the port.
  // Bigger maps have more cells per mile: the tick's time budget scales so crossings take the same real time.
  let time = distanceScale(s.t.w, s.t.h);
  for (let steps = 0; time > 1e-9 && f.pos < f.path.length - 1 && steps < 96; steps++) {
    const why = routeRevoked(s, f);
    if (why) { turnHome(s, f, why); if (f.pos >= f.path.length - 1) break; }
    const cell = f.path[f.pos];
    const sea = s.t.terrain[cell] !== LAND || Boolean(s.t.bridge?.[cell]);
    // Existing wait is measured in base column ticks; a complete cell costs 2.
    const speed = sea ? CONFIG.shipSpeedSea * CONFIG.shipTicksPerCell : inNeutralLand(s, f, cell) ? CONFIG.columnSpeedNeutral : 1;
    const cost = Math.max(0, CONFIG.shipTicksPerCell - f.wait) / speed;
    if (cost > time + 1e-9) { f.wait += time * speed; break; }
    time -= cost; f.wait = 0; f.pos++;
  }
  // Mixed land/sea routes switch mode from the terrain under the column, in either direction.
  if (f.embarkIndex !== undefined) {
    const atSea = f.homebound ? f.pos < f.embarkIndex : f.pos > f.embarkIndex;
    f.mode = atSea && f.pos < f.path.length - 1 ? "sea" : "land";
  }
  if (f.pos >= f.path.length - 1) {
    landFleet(s, f);
    f.troops = -1;
  }
}

/** Share of the AI's home landmass that is owned by anyone. */
/** Passable cells of each landmass, listed once per terrain (landmasses never change in play). */
const continentCells = new WeakMap<Int32Array, Map<number, Int32Array>>();
function cellsOfContinent(t: Terrain, cont: number): Int32Array {
  let byCont = continentCells.get(t.continent);
  if (!byCont) { byCont = new Map(); continentCells.set(t.continent, byCont); }
  let cells = byCont.get(cont);
  if (!cells) {
    const list: number[] = [];
    for (let i = 0; i < t.w * t.h; i++) if (t.continent[i] === cont && passable(t, i)) list.push(i);
    cells = Int32Array.from(list); byCont.set(cont, cells);
  }
  return cells;
}
function homeClaimed(s: GameState, e: Empire) {
  const { t } = s;
  const cap = s.capital[e.id];
  if (cap < 0) return 0;
  const cells = cellsOfContinent(t, t.continent[cap]);
  let owned = 0;
  for (let k = 0; k < cells.length; k++) if (s.owner[cells[k]] >= 0) owned++;
  return cells.length ? owned / cells.length : 0;
}

function aiOverseas(s: GameState, e: Empire): boolean {
  if (s.tick < 300) return false; // let fronts settle after a map starts
  const { t } = s;
  const home = t.continent[s.capital[e.id]];
  let best = -1,
    bestScore = -Infinity;
  for (let k = 0; k < 80; k++) {
    const c = (Math.random() * t.w * t.h) | 0;
    if (!passable(t, c) || !t.shore[c] || t.continent[c] === home) continue;
    const o = s.owner[c];
    if (o === e.id || (o >= 0 && !canInvade(s, e.id, o))) continue;
    // Landing on someone else's shore is a war: only where already at war, or where the war is worth it.
    if (o < 0 || !isAtWar(s, e.id, o)) continue; // no island colonization; landings only in declared wars
    if (s.fleets.some((f) => f.empire === e.id && f.region === t.continent[c])) continue;
    const score = (o < 0 ? 500 : 0) + Math.random() * 200;
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  if (best < 0) return false;
  return overseasAttack(s, e.id, best, e.troops * CONFIG.aiInvadeShare) === null;
}

// ---- Tactical AI ----

type Style = "aggressive" | "cautious" | "opportunist";

function styleOf(p: Personality): Style {
  if (p.aggression >= 0.65) return "aggressive";
  if (p.aggression <= 0.45) return "cautious";
  return "opportunist";
}

interface BorderFoe { n: number; cell: number; sal: number }
const scanCache = new WeakMap<GameState, { tick: number; data: Map<number, { neutral: number; foes: Map<number, BorderFoe> }> }>();
/** Ticks the AI border scan may stay cached: grows with map area and, late game, with frontier length — the sync and sliced paths share it so AI turns never force a full rescan mid-frame. */
function scanStale(s: GameState): number {
  const frontier = s.flow.ready ? s.flow.count : 0;
  return 5 * areaScale(s.t.w, s.t.h) * (frontier > 120000 ? 3 : frontier > 40000 ? 2 : 1);
}
function borderScan(s: GameState) {
  const hit = scanCache.get(s);
  // AI strategy tolerates a few ticks of staleness; rescanning the whole map every tick was a major cost on big maps.
  if (hit && s.tick >= hit.tick && s.tick - hit.tick < scanStale(s)) return hit.data;
  runSteps(borderScanSteps(s));
  return scanCache.get(s)!.data;
}
/** Refresh the AI border scan in resumable slices (no-op while the cached scan is fresh). */
function* borderScanSteps(s: GameState): Generator<void, void> {
  const hit = scanCache.get(s);
  // Whole-grid scan: on bigger maps it refreshes less often so its cost per game day stays flat.
  if (hit && s.tick >= hit.tick && s.tick - hit.tick < scanStale(s)) return;
  const { t, owner } = s;
  const w = t.w, n = t.w * t.h;
  const data = new Map<number, { neutral: number; foes: Map<number, BorderFoe> }>();
  const visit = (e: number, m: number) => {
    if (!passable(t, m)) return;
    const o = owner[m];
    if (o === e) return;
    let rec = data.get(e);
    if (!rec) { rec = { neutral: 0, foes: new Map() }; data.set(e, rec); }
    if (o < 0) { rec.neutral++; return; }
    let f = rec.foes.get(o);
    if (!f) { f = { n: 0, cell: m, sal: -1 }; rec.foes.set(o, f); }
    f.n++;
    if (Math.random() < 0.2) f.cell = m;
    const x = m % w;
    let sup = 0;
    if (x > 0 && owner[m - 1] === o) sup++;
    if (x < w - 1 && owner[m + 1] === o) sup++;
    if (m >= w && owner[m - w] === o) sup++;
    if (m + w < n && owner[m + w] === o) sup++;
    if (sup <= 1) f.sal = m;
  };
  // Only frontier cells can touch another owner: walk the incrementally kept border list, not the whole grid.
  if (!s.flow.ready) { rebuildFlowBorder(s); yield; }
  const list = s.flow.border, count = s.flow.count;
  for (let k = 0; k < count; k++) {
    if ((k & 32767) === 32767) yield;
    const i = list[k];
    const e = owner[i];
    if (e < 0) continue;
    const x = i % w;
    if (x > 0 && owner[i - 1] !== e) visit(e, i - 1);
    if (x < w - 1 && owner[i + 1] !== e) visit(e, i + 1);
    if (i >= w && owner[i - w] !== e) visit(e, i - w);
    if (i + w < n && owner[i + w] !== e) visit(e, i + w);
  }
  scanCache.set(s, { tick: s.tick, data });
}

/** A bot that is clearly winning may turn down an enemy's plea for peace. */
function botRejectsPeace(s: GameState, victor: number, loser: number): boolean {
  const V = s.empires[victor], L = s.empires[loser];
  if (!V || !L || V.isPlayer || V.troops < L.troops * 2 || Math.random() >= 0.5) return false;
  msg(s, `${V.name} rejects ${L.name}'s plea for peace`);
  return true;
}

function aiThink(s: GameState, e: Empire) {
  aiSeekAlliance(s, e.id);
  // Worn down by bombardment: sue for peace (or a ceasefire) instead of a perpetual stalemate.
  const tired = exhaustedPeace(s, e.id, true);
  if (tired >= 0 && Math.random() < CONFIG.aiStrategy.exhaustedPeaceChance) {
    if (offerPeaceConference(s, e.id, tired) || s.empires[tired]?.isPlayer) return;
    if (botRejectsPeace(s, tired, e.id)) return;
    endWar(s, e.id, tired);
    (s.truces ??= new Map()).set(pairKey(e.id, tired), s.tick + CONFIG.aiStrategy.truceTicks);
    msg(s, `War-weary ${e.name} sues for peace with ${s.empires[tired].name}`);
    return;
  }
  const cap = capOf(e);
  const pers = e.personality;
  if (e.troops < cap * (0.12 + 0.35 * (1 - pers.aggression)) && e.troops < 2000) return;
  const { t } = s;
  const style = styleOf(pers);
  // One shared border scan per tick serves every AI country (was a full-map scan per country).
  const scan = borderScan(s).get(e.id);
  const neutral = scan?.neutral ?? 0;
  const enemies = new Map<number, number>();
  const enemyCell = new Map<number, number>();
  let salientTarget = -1,
    salientCell = -1;
  if (scan) for (const [o, r] of scan.foes) {
    if (!canInvade(s, e.id, o)) continue;
    enemies.set(o, r.n);
    enemyCell.set(o, r.cell);
    if (r.sal >= 0) { salientTarget = o; salientCell = r.sal; }
  }
  const myOffs = s.offensives.filter((o) => o.from === e.id);
  // Open-land armies with no open land left on the border go home instead of idling forever.
  if (!neutral) for (const o of myOffs) if (o.target < 0 && o.troops >= 1) dissolve(s, o);
  const traveling = s.fleets.some((f) => f.empire === e.id);
  // Overseas: once the home landmass is mostly claimed, ship troops to a far shore.
  if (Math.random() < 0.08 + 0.2 * pers.naval && homeClaimed(s, e) >= CONFIG.aiOverseasClaimed) {
    if (aiOverseas(s, e)) return;
  }
  if (neutral > 0 && (s.sc.freeplay || s.tick >= 300) && Math.random() < 0.55 + pers.expandBias * 0.4) {
    launch(s, e.id, -1, e.troops * (0.3 + 0.3 * pers.aggression));
    return;
  }
  const atWar = traveling || (s.combatMode !== "fronts" ? currentWars(s).some(([a, b]) => a === e.id || b === e.id) : myOffs.some((o) => o.target >= 0));
  // Overstretched on several fronts and losing: make a separate peace with the strongest enemy.
  const peace = peaceTarget(s, e.id, true);
  if (peace >= 0 && Math.random() < 0.1) {
    if (offerPeaceConference(s, e.id, peace) || s.empires[peace]?.isPlayer) return;
    if (botRejectsPeace(s, peace, e.id)) return;
    endWar(s, e.id, peace);
    (s.truces ??= new Map()).set(pairKey(e.id, peace), s.tick + CONFIG.aiStrategy.truceTicks);
    msg(s, `${e.name} signs a separate peace with ${s.empires[peace].name}`);
    return;
  }
  // At war: keep pressing bordering enemies (counter-attacks on the player, allies reinforcing a shared war).
  // Multi-front: one press budget is split across every bordering enemy by border length, so all fronts push at once.
  const presses = s.combatMode !== "flow" && Math.random() < CONFIG.aiStrategy.pressChance ? pressTargets(s, e.id, enemies.keys()) : [];
  if (presses.length) {
    const budget = e.troops * CONFIG.aiStrategy.pressShare;
    const weight = presses.reduce((n, p) => n + Math.max(1, enemies.get(p.foe) ?? 1), 0);
    for (const press of presses) {
      const send = budget * Math.max(1, enemies.get(press.foe) ?? 1) / weight;
      if (send < 1) continue;
      const off = press.reinforce ? myOffs.find((o) => o.target === press.foe) : undefined;
      if (off) { e.troops -= send; off.troops += send; }
      else launch(s, e.id, press.foe, send, { focus: press.foe === salientTarget ? salientCell : enemyCell.get(press.foe) });
    }
    return;
  }
  const affordable = canAffordWar(s, e.id);
  // A slim, aggression-scaled chance per think to weigh a war; opportunists also watch for distracted neighbors.
  const declareRoll = affordable && Math.random() < CONFIG.aiWarChance * CONFIG.aiStrategy.declareMult * (0.4 + pers.aggression);
  const pounceRoll = affordable && !declareRoll && Math.random() < CONFIG.aiStrategy.opportunityChance * (style === "cautious" ? 0.3 : style === "opportunist" ? 1.5 : 1);
  const announce = (foe: number, opp: number) => {
    s.lastAiWar = s.tick;
    msg(s, opp >= CONFIG.aiStrategy.opportunityScore ? `${e.name} seizes the moment and attacks ${s.empires[foe].name}` : `${e.name} declares war on ${s.empires[foe].name}`);
  };
  if (!atWar && !neutral && declareRoll && s.tick >= 300) {
    const distant = s.empires.filter((foe) => foe.alive && foe.id !== e.id && !enemies.has(foe.id)).map((foe) => foe.id);
    const pick = pickWarTarget(s, e.id, distant);
    if (pick && distantAttack(s, e.id, pick.foe, e.troops * 0.45) === null) { announce(pick.foe, pick.opportunity); return; }
  }
  // Neighbor wars: weighed against strength, allies and current fronts (see aiStrategy.ts).
  if (enemies.size && (declareRoll || pounceRoll)) {
    const pick = pickWarTarget(s, e.id, enemies.keys(), Math.random, !declareRoll);
    if (!pick) return;
    const tgt = pick.foe;
    announce(tgt, pick.opportunity);
    if (style === "aggressive") {
      // Schwerpunkt: 60% of troops on one narrow front
      launch(s, e.id, tgt, e.troops * 0.6, { focus: tgt === salientTarget ? salientCell : enemyCell.get(tgt) });
    } else if (style === "opportunist") {
      // Flanking: hit the base of enemy salients
      launch(s, e.id, tgt, e.troops * 0.45, { focus: tgt === salientTarget ? salientCell : enemyCell.get(tgt) });
    } else {
      // Cautious: a probing attack on one front, then reserves to a front that advances
      launch(s, e.id, tgt, e.troops * 0.25, { focus: enemyCell.get(tgt) });
      const prog = myOffs.find((o) => o.fronts.some((f) => f.gained > 0));
      if (prog && Math.random() < 0.5) {
        const r = e.troops * 0.25;
        if (r >= 1) {
          e.troops -= r;
          prog.troops += r;
        }
      }
    }
  }
}

// ---- Player actions ----

/** Player tap: returns a status message. */
export function playerTap(
  s: GameState,
  c: number,
  pct: number,
  axis?: { x: number; y: number },
  via: "border" | "spot" | "sea" = "border",
): string {
  if (s.phase === "spawn") return spawnPlayer(s, c) ?? "Your country is ready";
  if (s.phase !== "play") return "";
  const { t } = s;
  if (t.terrain[c] !== LAND) return "Water can't be captured";
  if (s.owner[c] === 0) return ""; // own cell: the UI selects a front
  if (!passable(t, c)) return "Rivers can't be crossed";
  const target = s.owner[c];
  if (target > 0 && !canInvade(s, 0, target)) return "End the treaty before attacking";
  if (s.combatMode === "tokens" && target >= 0 && !isAtWar(s, 0, target)) return "Declare war?";
  if (s.combatMode === "flow") {
    s.flow.aggression = 0.7;
    if (s.flow.target === target) { s.flow.target = null; return "Push stopped"; }
    if (target >= 0 && !isAtWar(s, 0, target)) return "Declare war?";
    s.flow.target = target;
    if (via === "sea" || !sharesBorder(s, 0, target)) {
      const err = via === "sea" ? overseasAttack(s, 0, c, available(s) * pct, undefined, true) : target >= 0 ? distantAttack(s, 0, target, available(s) * pct) : overseasAttack(s, 0, c, available(s) * pct);
      if (err) { if (via !== "sea") s.flow.target = null; return err; }
      // The allocated coins sail with the transport and land as an expedition fund.
      const fleet = s.fleets.filter((f) => f.empire === 0).pop();
      if (fleet) { const coins = (s.treasury.coins[0] ?? 0) * pct; s.treasury.coins[0] -= coins; fleet.coins = (fleet.coins ?? 0) + coins; }
      return `${fleet?.mode === "land" ? "Convoy marches" : "Boat sails"} with ${Math.round(fleet?.coins ?? 0)} coins`;
    }
    if (target < 0) return "Pushing into open land";
    s.flow.allocShare = pct;
    const coins = allocateAttack(s, 0, target, pct);
    return `Pushing against ${s.empires[target].name} with ${Math.round(coins)} coins`;
  }
  const troops = available(s) * pct;
  if (via === "sea") return overseasAttack(s, 0, c, troops, undefined, true) ?? `Boats sail for that coast with ${Math.round(troops)} troops`;
  // Land connection check: the target must touch our territory on the same landmass.
  const nb: number[] = [];
  let adjacent = false;
  for (let i = 0; i < t.w * t.h && !adjacent; i++) {
    if (s.owner[i] !== target) continue;
    if (t.continent[i] !== t.continent[c]) continue;
    for (const n of neighbors4(t, i, nb))
      if (s.owner[n] === 0) {
        adjacent = true;
        break;
      }
  }
  const name = target < 0 ? "open land" : s.empires[target].name;
  if (adjacent) {
    launch(s, 0, target, troops, { origin: c, axis: axis ?? null, focus: target < 0 ? undefined : c, sector: via === "spot" ? c : undefined });
    return target < 0 ? `Expanding with ${Math.round(troops)} troops` : via === "spot" ? `New front against ${name} at that spot` : `Attacking ${name}`;
  }
  const err = target >= 0 ? distantAttack(s, 0, target, troops) : overseasAttack(s, 0, c, troops);
  const transport = s.fleets.find((f) => f.empire === 0 && f.target === target);
  return err ?? `${transport?.mode === "land" ? "Troops march" : "Boat sails"} to ${name} with ${Math.round(troops)} troops`;
}

export function playerExpand(s: GameState, pct: number): string {
  if (s.phase !== "play") return "";
  if (s.combatMode === "flow") { s.flow.target = -1; s.flow.aggression = 0.7; return "Pushing into open land"; }
  const troops = available(s) * pct;
  launch(s, 0, -1, troops);
  return `Expanding with ${Math.round(troops)} troops`;
}

/** Select the player's front nearest a tapped own cell (for reinforce/withdraw). */
export function selectOwnFront(s: GameState, c: number): number | null {
  const x = (c % s.t.w) + 0.5,
    y = ((c / s.t.w) | 0) + 0.5;
  let best: number | null = null,
    bd = Infinity;
  for (const o of s.offensives) {
    if (o.from !== 0 || !o.fronts.length) continue;
    for (const f of o.fronts) {
      const d = (f.cx - x) ** 2 + (f.cy - y) ** 2;
      if (d < bd) {
        bd = d;
        best = o.id;
      }
    }
  }
  return bd <= 100 * 100 ? best : null;
}

export function reinforceOffensive(s: GameState, id: number, troops: number, from = 0): string {
  const player = s.empires[from];
  if (!player) return "No troops available";
  const o = s.offensives.find((x) => x.id === id && x.from === from);
  if (!o) return "That front is gone";
  troops = Math.min(troops, player.troops);
  if (troops < 1) return "No troops available";
  player.troops -= troops;
  o.troops += troops;
  return `Reinforced with ${Math.round(troops)} troops`;
}

export function setOrder(s: GameState, id: number, order: "advance" | "hold", from = 0): string {
  const o = s.offensives.find((x) => x.id === id && x.from === from);
  if (!o) return "That army is gone";
  o.order = order;
  return order === "hold" ? "Holding the line" : "Advancing";
}

export function withdrawOffensive(s: GameState, id: number, from = 0): string {
  const o = s.offensives.find((x) => x.id === id && x.from === from);
  if (!o) return "That front is gone";
  dissolve(s, o);
  s.offensives = s.offensives.filter((x) => x.id !== id);
  return "Withdrawn — troops fell back to the reserve";
}

// ---- Main tick ----

/** Every country's backup troops prioritize its threatened or occupied founding city. */
function mobilizeCapitalReserves(s: GameState) {
  for (const e of s.empires) {
    const city = s.capital[e.id];
    if (!e.alive || city < 0) continue;
    const occupier = s.owner[city];
    const threatened = s.offensives.some((o) => o.target === e.id && o.fronts.some((f) => f.cells.includes(city)));
    if (occupier === e.id && !threatened) continue;
    const target = occupier !== e.id ? occupier : s.offensives.find((o) => o.target === e.id)?.from;
    if (target === undefined || target < 0 || !s.empires[target]?.alive) continue;
    const relief = s.offensives.find((o) => o.from === e.id && o.target === target);
    for (const o of s.offensives) if (o.from === e.id && o !== relief) dissolve(s, o);
    s.offensives = s.offensives.filter((o) => o.troops >= 0);
    const backup = e.troops;
    if (backup >= CONFIG.minOffensiveTroops) launch(s, e.id, target, backup, { focus: city });
    const army = s.offensives.find((o) => o.from === e.id && o.target === target);
    if (army) army.reliefCapital = city;
  }
  // Recovered capitals release relief armies back to ordinary front behavior.
  for (const o of s.offensives) if (o.reliefCapital !== undefined && s.owner[o.reliefCapital] === o.from) delete o.reliefCapital;
}

/**
 * One game day. The work is split into ordered phases so the game screen can spread a
 * single expensive day over several animation frames (see `tickPhases`); running every
 * phase back to back, as here, is exactly the same simulation.
 */
export function tick(s: GameState) {
  const phases = tickPhases(s);
  if (!phases) return;
  for (const phase of phases) { const it = phase(); if (it) runSteps(it); }
}

/** A phase of a game day: plain work, or a resumable generator the caller steps through. */
export type TickPhase = () => Generator<void, unknown> | void;

/** The phases of one day in order, or null when the game is not being played. Calling the
 *  first phase advances the clock; the rest must follow in order before the next day. */
export function tickPhases(s: GameState): TickPhase[] | null {
  if (s.phase !== "play" || !s.empires[0]) return null;
  let tokens = false, planned = false;
  return [
    () => tickEconomy(s),
    () => {
      // The combat engine is read when combat runs, as in a single uninterrupted day.
      if (s.combatMode === "tokens") { tokens = true; return (function* () { planned = yield* planTokensSteps(s); })(); }
      if (s.combatMode === "fronts") { processOffensives(s); if (s.tick % 2 === 0) cleanupPass(s); }
      else tickFlowEconomy(s);
      return undefined;
    },
    () => (tokens && planned ? fightTokensSteps(s) : undefined),
    () => { if (tokens) { tickTokenPeace(s); if (s.tick % 8 === 0) cleanupPass(s, true); } },
    () => tickEnd(s),
  ];
}

function* tickEconomy(s: GameState): Generator<void, void> {
  s.tick++;
  if (s.reparations?.length) s.reparations = s.reparations.filter((r) => r.until >= s.tick && s.empires[r.from]?.alive && s.empires[r.to]?.alive);
  const { t } = s;
  const E = s.empires;
  if (s.missiles) stepMissiles(s);
  airRaids(s);
  if (s.combatMode !== "flow") stepTreasury(s);
  stepGoods(s);
  // Busy late-game worlds sample refugee movement half as often (the hop sizes are unchanged).
  if (s.tick % (s.wars.size > 8 ? 4 : 2) === 0) tickPopulationFlow(s);
  if (s.tick === 1 || s.tick % CONFIG.capitalReliefEvery === 0) {
    rebuildCapitalIndex(s); // includes newly created rebel countries
    // The full-grid scan runs in the background worker when one is attached.
    // City connectivity is a debug overlay only; skip the world BFS during normal play.
    if (s.debug && (s.tick === 1 || s.tick % (CONFIG.capitalReliefEvery * Math.ceil(areaScale(t.w, t.h))) === 0)) {
      const offload = s.tick === 1 ? undefined : supplyOffload.get(s);
      if (!offload || !offload(s)) updateCitySupply(s);
    }
    if (s.combatMode === "fronts") mobilizeCapitalReserves(s);
    if (s.tick === 1) syncPuppets(s);
  }
  // Staggered half of the capital cycle so one tick never carries all of it.
  if (s.tick > 1 && s.tick % CONFIG.capitalReliefEvery === 7) syncPuppets(s);
  // growth
  for (const e of E) {
    if (!e.alive) continue;
    if (e.demilitarizedUntil !== undefined && s.tick > e.demilitarizedUntil) { delete e.demilitarizedUntil; delete e.troopCapFactor; }
    const cap = capOf(e);
    const add = (e.populationCap ? 0.1 + armyPopulation(e) * 0.03 : 1 + e.cells * 0.06) * Math.max(0.05, 1 - e.troops / cap);
    let gain = add * cityOperationsMultiplier(s, e.id, CONFIG.capitalRecruitmentMult) * rulerRecruitMult(s, e.id) * toolsRecruitment(s, e);
    gain = recruitmentReparations(s, e.id, gain);
    const lord = s.overlord?.get(e.id);
    if (lord !== undefined && E[lord]?.alive) { const tribute = gain * CONFIG.puppetTribute; gain -= tribute; E[lord].troops = Math.min(capOf(E[lord]), E[lord].troops + tribute); }
    e.troops = Math.max(e.troops, Math.min(cap, e.troops + gain));
  }
  if (s.proposals?.size) expireProposals(s);
  recoverTrust(s);
  stepToolsStatuses(s);
  // fleets
  for (const f of s.fleets) if (f.troops >= 0) fleetTick(s, f);
  s.fleets = s.fleets.filter((f) => f.troops >= 0 && E[f.empire].alive);
  // AI. The shared border scan is refreshed first, in slices, rather than inside one decision.
  if (E.some((e) => e.alive && !e.isPlayer && !toolsAiFrozen(s, e) && e.cells > 0 && s.tick >= e.nextThink)) { yield* borderScanSteps(s); yield* neighborSteps(s); }
  for (const e of E)
    if (e.alive && !e.isPlayer && !toolsAiFrozen(s, e) && e.cells > 0 && s.tick >= e.nextThink) {
      e.nextThink = s.tick + 6 + ((Math.random() * 10) | 0);
      aiWarfare(s, e.id);
      aiMissiles(s, e.id);
      botBrain(s, e.id);
      aiThink(s, e);
      yield; // resumable between countries' decisions
    }
  // war weariness: AI countries sue for peace in long wars
  for (const o of [...s.offensives]) {
    if (o.target < 0) continue; // open-land expansion, not a war
    const e = E[o.from];
    if (!e || e.isPlayer || !e.alive || toolsAiFrozen(s, e)) continue;
    const wr = weariness(s, o.from, o.target);
    if (s.tick - o.startTick < wr.grace || godWarLocked(s, o.from, o.target)) continue;
    if (Math.random() < wr.chance * (1.2 - e.personality.aggression)) {
      if (offerPeaceConference(s, o.from, o.target)) continue;
      if (botRejectsPeace(s, o.target, o.from)) continue;
      dissolve(s, o);
      s.offensives = s.offensives.filter((x) => x.id !== o.id);
      const foe = E[o.target];
      if (foe?.alive) msg(s, `${e.name} and ${foe.name} make peace`);
    }
  }
  // Border guards are shown in every combat mode; Tokens updates them inside syncGarrisons.
  if (s.phase === "play" && s.combatMode !== "tokens") syncGuards(s, s.tokens ??= createTokenState());
}

// combat: Flow runs continuously from the animation clock.
function tickTokenPeace(s: GameState) {
  const E = s.empires;
  {
    for (const [k, started] of [...s.wars]) {
      const a = Math.floor(k / 4096), b = k % 4096;
      if (E[a]?.isPlayer || E[b]?.isPlayer || E[a]?.toolsStatus?.frozen || E[b]?.toolsStatus?.frozen || godWarLocked(s, a, b)) continue;
      const wr = weariness(s, a, b);
      if (s.tick - started >= wr.grace && Math.random() < wr.chance) endWar(s, a, b);
    }
  }
}

function tickFlowEconomy(s: GameState) {
  const E = s.empires;
  {
    stepFlowSupply(s);
    stepTreasury(s);
    for (const [k, started] of s.wars) {
      const a = Math.floor(k / 4096), b = k % 4096;
      if (E[a]?.isPlayer || E[b]?.isPlayer || E[a]?.toolsStatus?.frozen || E[b]?.toolsStatus?.frozen) continue;
      const wr = weariness(s, a, b);
      if (s.tick - started >= wr.grace && (outOfCoins(s, a, b) || (wr.grace < CONFIG.warWearinessTicks && Math.random() < wr.chance))) godPeace(s, a, b);
    }
  }
}

/** End dormant AI-vs-AI wars that have gone 300+ ticks with no shared border, armies, fleets or combat. */
export function pruneDormantWars(s: GameState) {
  if (!s.wars.size) return;
  const E = s.empires;
  const engaged = new Set<number>();
  for (const o of s.offensives) if (o.target >= 0 && o.troops > 0) engaged.add(pairKey(o.from, o.target));
  for (const f of s.fleets) if (f.target !== undefined && f.target >= 0 && f.troops >= 0) engaged.add(pairKey(f.empire, f.target));
  for (const m of s.missiles?.inFlight ?? []) {
    const tgt = s.owner[m.target];
    if (tgt !== undefined && tgt >= 0 && tgt !== m.owner) engaged.add(pairKey(m.owner, tgt));
  }
  let needBorderScan = false;
  for (const k of s.wars.keys()) {
    const a = Math.floor(k / 4096), b = k % 4096;
    if (!E[a]?.alive || !E[b]?.alive || E[a].isPlayer || E[b].isPlayer || E[a].toolsStatus?.frozen || E[b].toolsStatus?.frozen || godWarLocked(s, a, b)) continue;
    if (!engaged.has(k)) { needBorderScan = true; break; }
  }
  const borderPairs = new Set<number>();
  if (needBorderScan) {
    if (!s.flow.ready) rebuildFlowBorder(s);
    const w = s.t.w, len = s.owner.length, owner = s.owner, list = s.flow.border, count = s.flow.count;
    const mark = (a: number, b: number) => {
      if (b < 0 || b === a) return;
      const pk = pairKey(a, b);
      if (s.wars.has(pk)) borderPairs.add(pk);
      const la = s.overlord?.get(a), lb = s.overlord?.get(b);
      if (la !== undefined && la !== b) { const k = pairKey(la, b); if (s.wars.has(k)) borderPairs.add(k); }
      if (lb !== undefined && lb !== a) { const k = pairKey(a, lb); if (s.wars.has(k)) borderPairs.add(k); }
    };
    for (let k = 0; k < count; k++) {
      const c = list[k], a = owner[c];
      if (a < 0) continue;
      const x = c % w;
      if (x > 0) mark(a, owner[c - 1]);
      if (x < w - 1) mark(a, owner[c + 1]);
      if (c >= w) mark(a, owner[c - w]);
      if (c + w < len) mark(a, owner[c + w]);
    }
  }
  for (const [k, started] of [...s.wars]) {
    const a = Math.floor(k / 4096), b = k % 4096;
    if (!E[a]?.alive || !E[b]?.alive || E[a].isPlayer || E[b].isPlayer || E[a].toolsStatus?.frozen || E[b].toolsStatus?.frozen || godWarLocked(s, a, b)) continue;
    const war = rememberWar(s, a, b);
    if (war.lastActive === undefined) war.lastActive = started;
    if (engaged.has(k) || borderPairs.has(k)) { war.lastActive = s.tick; continue; }
    if (s.tick - war.lastActive >= CONFIG.dormantWarTicks) {
      endWar(s, a, b);
      msg(s, `${E[a].name} and ${E[b].name} sign a white peace`);
    }
  }
}

function tickEnd(s: GameState) {
  const E = s.empires;
  if (s.tick % 10 === 0) { collapseCheck(s); stepBridgeDecay(s, 10); pruneDormantWars(s); }
  stepCultures(s);
  stepLeaders(s);
  stepChaos(s);
  stepFreeplay(s);
  ensureUniqueColors(s); // Linear mutation check; colour comparisons only after a change.
  // Territory share never ends the world; only losing the player's country stops play.
  if (s.spectator) return;
  if (!E[0].alive) s.phase = "lost";
}

// ---- Labels (largest region + PCA) ----
export type { LabelTarget } from "./gridAnalysis";

/** Synchronous label geometry; the game screen normally asks the background worker instead. */
export function computeLabels(s: GameState): LabelTarget[] {
  return labelsFromGrid(s.owner, s.t.w, s.t.h, s.empires.map((e) => e.name));
}

/** Persistent diplomacy survives switching territory engines. */
export function isAtWar(s: GameState, a: number, b: number): boolean {
  return canInvade(s, a, b) && s.wars.has(pairKey(a, b));
}
export function setCombatMode(s: GameState, mode: CombatMode) {
  if (s.combatMode === mode) return;
  const wars = currentWars(s);
  const expansion = s.offensives.some((o) => o.from === 0 && o.target < 0);
  for (const [a, b] of wars) if (!s.wars.has(pairKey(a, b))) s.wars.set(pairKey(a, b), s.tick);
  const totals = s.empires.map((e) => e.troops + s.offensives.filter((o) => o.from === e.id).reduce((sum, o) => sum + Math.max(0, o.troops), 0));
  for (const o of s.offensives) dissolve(s, o);
  for (const e of s.empires) if (e.alive) e.troops = totals[e.id];
  s.offensives = [];
  s.tokens = createTokenState();
  s.combatMode = mode;
  if (mode === "flow") { rebuildFlowBorder(s); if (expansion) s.flow.target = -1; }
  else {
    for (const [a, b] of wars) { launch(s, a, b, s.empires[a].troops * 0.5); launch(s, b, a, s.empires[b].troops * 0.4); }
    if (expansion || s.flow.target === -1) playerExpand(s, s.flow.aggression);
    s.flow.target = null;
    if (mode === "tokens") syncTokens(s);
  }
}

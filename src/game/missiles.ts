// Missile strikes, craters and air defense. Pure simulation: launch from a city toward any target cell
// (over land or water), fly, may be intercepted by SAM sites, impact and leave a crater.
// Strikes damage infrastructure and inflict local military and civilian losses.
import { civilianDeaths, displacePopulation, recordMilitaryLoss } from "./demographics";
import { CONFIG } from "./config";
import { LAND } from "./terrain";
import { distanceScale } from "./mapSize";
import { isFriendly, openWar, capOf, capture, currentWars, isAllied, isAtWar, launch, msg, releaseCell, type GameState } from "./state";
import { constructionBlock, payConstruction } from "./goods";
import { ensureEquipment } from "./equipmentMarket";

export type MissileKind = "conventional" | "nuke" | "void";
export interface Missile { id: number; owner: number; from: number; target: number; launchTick: number; impactTick: number; tried?: number[]; kind?: MissileKind }
export interface Crater { cell: number; x: number; y: number; radius: number; owner: number; tick: number; kind?: MissileKind }
export interface Silo { cell: number; owner: number; next: number }
/** Surface-to-air missile site. `ammo` ready interceptors (default a full magazine); when empty it reloads until `next`. */
export interface Sam { cell: number; owner: number; next: number; ammo?: number; shotAt?: number }
/** An interceptor missile in flight from a SAM toward the point where it meets its target. */
export interface Interceptor { id: number; sam: number; owner: number; missile: Missile; launchTick: number; hitTick: number; hitP: number; chance: number }
/** A finished interception (flak burst), kept briefly for rendering. `p` is the target missile's flight progress. */
export interface Intercept { sam: number; owner: number; missile: Missile; p: number; tick: number; hit: boolean }
/** A recent AI strike, so allies at war with the same enemy can join it on the same target. */
export interface StrikePlan { by: number; foe: number; target: number; tick: number }
export interface MissileState {
  inFlight: Missile[]; craters: Crater[]; nextId: number; lastLaunch: Map<number, number>; silos?: Silo[]; auto?: Set<number>;
  sams?: Sam[]; intercepts?: Intercept[]; interceptors?: Interceptor[]; tracked?: Set<number>; plans?: StrikePlan[];
  /** War exhaustion from bombardment per country (0..max), decays slowly; feeds AI peace decisions. */
  exhaustion?: Map<number, number>;
  voidCells?: Set<number>;
}

/** Bombardment exhaustion of a country (0 when never hit). */
export const exhaustionOf = (s: GameState, id: number): number => s.missiles?.exhaustion?.get(id) ?? 0;

function addExhaustion(s: GameState, ms: MissileState, id: number, n: number) {
  const x = CONFIG.missiles.exhaustion;
  (ms.exhaustion ??= new Map()).set(id, Math.min(x.max, (ms.exhaustion.get(id) ?? 0) + n));
}

/** Missile speeds and weapon ranges in this map's cells: bigger maps scale them up so strikes, interceptions
 * and blasts cover the same share of the world in the same time at any map size. */
export interface MissileReach { cellsPerTick: number; interceptorCellsPerTick: number; samRange: number; samWarnRange: number; blastRadius: number; nukeBlastRadius: number; craterRadius: number; nukeCraterRadius: number; salvoSpread: number }
const reachCache = new WeakMap<object, MissileReach>();
export function missileReach(s: Pick<GameState, "t">): MissileReach {
  let r = reachCache.get(s.t);
  if (!r) {
    const m = CONFIG.missiles, k = distanceScale(s.t.w, s.t.h);
    r = { cellsPerTick: m.cellsPerTick * k, interceptorCellsPerTick: m.interceptorCellsPerTick * k, samRange: m.samRange * k,
      samWarnRange: m.samWarnRange * k, blastRadius: Math.round(m.blastRadius * k), nukeBlastRadius: Math.round(m.blastRadius * m.nukeBlastMultiplier * k),
      craterRadius: m.craterRadius * k, nukeCraterRadius: m.nukeCraterRadius * k, salvoSpread: m.salvoSpread * k };
    reachCache.set(s.t, r);
  }
  return r;
}

const pk = (a: number, b: number) => Math.min(a, b) * 4096 + Math.max(a, b);
/** Own launch point, else a puppet's capital. */
export function launchCell(s: GameState, by: number): number {
  if (s.capital[by] >= 0 && !s.missiles?.voidCells?.has(s.capital[by])) return s.capital[by];
  for (const [p, o] of s.overlord ?? []) if (o === by && s.capital[p] >= 0 && s.owner[s.capital[p]] === p) return s.capital[p];
  return -1;
}
/** Cells `by` may build on: its own and its puppets'. */
const isMine = (s: GameState, by: number, c: number) => { const o = s.owner[c]; return o === by || (o >= 0 && s.overlord?.get(o) === by); };

export const missileState = (s: GameState): MissileState =>
  (s.missiles ??= { inFlight: [], craters: [], nextId: 1, lastLaunch: new Map() });

/** Same national troop pool shown by the HUD; division strengths are shares, not extra troops. */
export function missileTroops(s: GameState, by: number): number {
  let total = Math.max(0, s.empires[by]?.troops ?? 0);
  for (const army of s.offensives) if (army.from === by) total += Math.max(0, army.troops);
  for (const fleet of s.fleets) if (fleet.empire === by) total += Math.max(0, fleet.troops);
  return total;
}

/** Spend reserves first, then the same proportion of each deployed pool. */
function payMissile(s: GameState, by: number, price: number) {
  const e = s.empires[by];
  if (!e) return;
  const reserve = Math.max(0, e.troops), used = Math.min(reserve, price);
  const deployed = missileTroops(s, by) - reserve;
  e.troops = reserve - used;
  const remainder = price - used;
  if (remainder <= 0 || deployed <= 0) return;
  const keep = Math.max(0, 1 - remainder / deployed);
  for (const army of s.offensives) if (army.from === by) army.troops = Math.max(0, army.troops) * keep;
  for (const fleet of s.fleets) if (fleet.empire === by) fleet.troops = Math.max(0, fleet.troops) * keep;
  for (const division of s.tokens?.divisions ?? []) if (division.empire === by) division.strength *= keep;
}

/** Why a launch is not possible right now, or null when it is. */
export function launchBlock(s: GameState, by: number, target: number, fromCell?: number, count = 1, price = CONFIG.missiles.cost * count): string | null {
  const e = s.empires[by], m = CONFIG.missiles;
  if (s.phase !== "play" || !e?.alive) return "Game not running";
  if (target < 0 || target >= s.owner.length) return "Off the map";
  if (isFriendly(s, by, s.owner[target])) return "Treaty partners cannot be targeted";
  if (fromCell !== undefined && (fromCell < 0 || fromCell >= s.owner.length || !isMine(s, by, fromCell))) return "Launch from your own territory";
  if (fromCell === undefined && launchCell(s, by) < 0) return "No capital to launch from";
  if (missileTroops(s, by) < price) return `Need ${(price * 1000).toLocaleString("en-US")} troops`;
  const last = missileState(s).lastLaunch.get(by);
  if (m.cooldownTicks > 0 && last !== undefined && s.tick - last < m.cooldownTicks) return "Missiles reloading";
  return null;
}

function fire(s: GameState, by: number, target: number, from: number, kind: MissileKind = "conventional", free = false): Missile {
  const ms = missileState(s), m = CONFIG.missiles, w = s.t.w;
  const dist = Math.hypot((from % w) - (target % w), ((from / w) | 0) - ((target / w) | 0));
  const missile: Missile = { id: ms.nextId++, owner: by, from, target, launchTick: s.tick, impactTick: s.tick + Math.max(1, Math.ceil(dist / missileReach(s).cellsPerTick)), kind };
  if (!free) payMissile(s, by, kind === "nuke" ? nukePrice(s, by) : m.cost);
  ms.inFlight.push(missile);
  ms.lastLaunch.set(by, s.tick);
  return missile;
}

/** Nuclear warheads cost a fixed 3,000,000 troops (3,000 internal units). */
export function nukePrice(_s: GameState, _by: number): number { return CONFIG.missiles.nukeCost; }
/** Nuclear targets may be any map cell, including own land, allies and water. */
export function nukeBlock(s: GameState, by: number, target: number, free = false): string | null {
  const e = s.empires[by];
  if (s.phase !== "play" || !e?.alive) return "Game not running";
  if (s.noMissiles) return "Missiles are off in this game";
  if (!Number.isInteger(target) || target < 0 || target >= s.owner.length) return "Off the map";
  if (launchCell(s, by) < 0) return "No capital to launch from";
  const price = free ? 0 : nukePrice(s, by);
  if (missileTroops(s, by) < price) return `Need ${(price * 1000).toLocaleString("en-US")} troops`;
  return null;
}
/** Free Tools barrage; bounded to protect the match from accidental enormous allocations. */
export function launchToolsMissiles(s: GameState, by: number, target: number, count: number): Missile[] | string {
  if (!Number.isInteger(count) || count < 1 || count > 1000) return "Choose 1–1000 missiles";
  const owner = s.empires[by]?.alive ? by : s.empires.find(e => e.alive && e.cells > 0)?.id;
  if (owner === undefined) return "No launch country available";
  const block = nukeBlock(s, owner, target, true); if (block) return block;
  const out: Missile[] = [], ms = missileState(s), from = launchCell(s, owner), w = s.t.w;
  const distance = Math.hypot(from % w - target % w, Math.floor(from / w) - Math.floor(target / w));
  for (let i = 0; i < count; i++) {
    const missile: Missile = { id: ms.nextId++, owner, from, target, kind: "conventional", launchTick: s.tick, impactTick: s.tick + Math.max(1, Math.ceil(distance / missileReach(s).cellsPerTick)) };
    ms.inFlight.push(missile); out.push(missile);
  }
  return out;
}

/** Launch a missile from the empire's capital at a target cell. Returns the missile or an error message. */
export function launchMissile(s: GameState, by: number, target: number, fromCell?: number): Missile | string {
  const block = launchBlock(s, by, target, fromCell);
  if (block) return block;
  const missile = fire(s, by, target, fromCell ?? launchCell(s, by));
  msg(s, `${s.empires[by].name} launches a missile`);
  return missile;
}

/** Launch a nuclear warhead. SAM interception works exactly as for conventional missiles. */
export function launchNuke(s: GameState, by: number, target: number, free = false): Missile | string {
  const block = nukeBlock(s, by, target, free);
  if (block) return block;
  const missile = fire(s, by, target, launchCell(s, by), "nuke", free);
  msg(s, `${s.empires[by].name} launches a nuclear warhead`);
  return missile;
}

/** The cosmic artifact is a one-use inventory item, not a conventional missile. */
export function voidBlock(s: GameState, by: number, target: number): string | null {
  if (s.phase !== "play" || !s.empires[by]?.alive) return "Game not running";
  if (!Number.isInteger(target) || target < 0 || target >= s.owner.length) return "Off the map";
  if (launchCell(s, by) < 0) return "No capital to launch from";
  if ((ensureEquipment(s).voidNukes[by] ?? 0) < 1) return "No Void Nuke in stock";
  return null;
}
export function launchVoidNuke(s: GameState, by: number, target: number): Missile | string {
  const blocked = voidBlock(s, by, target); if (blocked) return blocked;
  const m = ensureEquipment(s); m.voidNukes[by] = (m.voidNukes[by] ?? 0) - 1;
  const missile = fire(s, by, target, launchCell(s, by), "void", true);
  msg(s, `${s.empires[by]?.name} unleashes a Void Nuke`);
  return missile;
}

/** Saturation strike: several missiles at once around a target, to overwhelm SAM sites. */
export function launchSalvo(s: GameState, by: number, target: number, count = CONFIG.missiles.salvoSize): Missile[] | string {
  const block = launchBlock(s, by, target, undefined, count);
  if (block) return block;
  const w = s.t.w, h = s.t.h, sp = missileReach(s).salvoSpread, tx = target % w, ty = (target / w) | 0, out: Missile[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2, r = i === 0 ? 0 : sp;
    const x = Math.min(w - 1, Math.max(0, Math.round(tx + Math.cos(a) * r))), y = Math.min(h - 1, Math.max(0, Math.round(ty + Math.sin(a) * r)));
    out.push(fire(s, by, y * w + x, launchCell(s, by)));
  }
  msg(s, `${s.empires[by].name} launches a ${count}-missile salvo`);
  return out;
}

/** 0..1 flight progress, for rendering. */
export const flightProgress = (s: GameState, mi: Missile) =>
  Math.min(1, (s.tick - mi.launchTick) / Math.max(1, mi.impactTick - mi.launchTick));

/** Can this SAM shoot at this missile? Never at its own side or allies. */
const hostile = (s: GameState, sam: Sam, mi: Missile) => mi.kind !== "void" && sam.owner !== mi.owner && !isFriendly(s, sam.owner, mi.owner);
/** SAMs only shoot at missiles from countries at war with them, or aimed at their own land — neutral
 * air defense lets passing missiles through. */
const engages = (s: GameState, sam: Sam, mi: Missile) => isAtWar(s, sam.owner, mi.owner) || s.owner[mi.target] === sam.owner;

/** Straight-line sim position of a missile at a given tick. */
export function missilePos(s: GameState, mi: Missile, at = s.tick) {
  const w = s.t.w, p = Math.min(1, Math.max(0, (at - mi.launchTick) / Math.max(1, mi.impactTick - mi.launchTick)));
  const fx = mi.from % w, fy = (mi.from / w) | 0;
  return { x: fx + ((mi.target % w) - fx) * p, y: fy + (((mi.target / w) | 0) - fy) * p, p };
}

/** Hit chance by intercept distance: samInterceptNear point blank, falling to samInterceptFar at the edge of samRange. */
export function interceptChance(d: number, range: number = CONFIG.missiles.samRange) {
  const m = CONFIG.missiles, k = Math.min(1, Math.max(0, d / range));
  return m.samInterceptNear + (m.samInterceptFar - m.samInterceptNear) * k;
}

const samAmmo = (sam: Sam) => sam.ammo ?? CONFIG.missiles.samMagazine;

/** Two-tier air defense. Radar tracks missiles inside samWarnRange; inside samRange a site with a ready
 * interceptor fires one at the predicted meeting point (shoot-look-shoot: one in the air per missile per site).
 * The roll happens when the interceptor arrives; the magazine then reloads, so salvos saturate it. */
function stepInterceptions(s: GameState, ms: MissileState) {
  const m = CONFIG.missiles, w = s.t.w, sams = ms.sams, reach = missileReach(s);
  // 1. Interceptors that reach their target this tick.
  if (ms.interceptors?.length) {
    const left: Interceptor[] = [];
    for (const it of ms.interceptors) {
      if (s.tick < it.hitTick) { left.push(it); continue; }
      const i = ms.inFlight.indexOf(it.missile);
      const hit = i >= 0 && Math.random() < it.chance;
      (ms.intercepts ??= []).push({ sam: it.sam, owner: it.owner, missile: it.missile, p: it.hitP, tick: s.tick, hit });
      if (hit) {
        ms.inFlight.splice(i, 1);
        msg(s, `${s.empires[it.owner]?.name ?? "Air defense"} intercepts a missile`);
      }
    }
    ms.interceptors = left;
  }
  if (sams?.length) {
    // 2. Reload empty magazines.
    for (const sam of sams) if (samAmmo(sam) <= 0 && s.tick >= sam.next) sam.ammo = m.samMagazine;
    // 3. Track and engage. Unengaged missiles first, so a salvo spreads the magazine instead of doubling up.
    const engaged = (mi: Missile) => ms.interceptors?.some((x) => x.missile === mi) ?? false;
    const order = [...ms.inFlight].sort((a, b) => Number(engaged(a)) - Number(engaged(b)));
    for (const mi of order) {
      const pos = missilePos(s, mi);
      for (const sam of sams) {
        if (!hostile(s, sam, mi)) continue;
        const sx = sam.cell % w, sy = (sam.cell / w) | 0, d = Math.hypot(sx - pos.x, sy - pos.y);
        if (d > reach.samWarnRange) continue;
        ms.tracked ??= new Set();
        if (!ms.tracked.has(mi.id)) {
          ms.tracked.add(mi.id);
          if (sam.owner === 0 && s.empires[0]?.isPlayer && engages(s, sam, mi)) msg(s, "Radar: incoming missile tracked");
        }
        if (!engages(s, sam, mi)) continue;
        if (d > reach.samRange || samAmmo(sam) <= 0 || s.tick < (sam.shotAt ?? -Infinity) + m.samShotGap) continue;
        if (ms.interceptors?.some((x) => x.missile === mi && x.sam === sam.cell)) continue;
        // Predict the meeting point (two refinement passes on flight time).
        let T = Math.max(1, Math.ceil(d / reach.interceptorCellsPerTick)), meet = missilePos(s, mi, s.tick + T);
        for (let k = 0; k < 2; k++) {
          T = Math.max(1, Math.ceil(Math.hypot(sx - meet.x, sy - meet.y) / reach.interceptorCellsPerTick));
          meet = missilePos(s, mi, s.tick + T);
        }
        if (s.tick + T >= mi.impactTick) continue; // too late to catch it
        const md = Math.hypot(sx - meet.x, sy - meet.y);
        if (md > reach.samRange) continue;
        sam.ammo = samAmmo(sam) - 1;
        sam.shotAt = s.tick;
        if (sam.ammo <= 0) sam.next = s.tick + m.samCooldownTicks;
        (ms.interceptors ??= []).push({ id: ms.nextId++, sam: sam.cell, owner: sam.owner, missile: mi, launchTick: s.tick, hitTick: s.tick + T, hitP: meet.p, chance: interceptChance(md, reach.samRange) });
      }
    }
  }
  if (ms.tracked?.size) for (const id of ms.tracked) if (!ms.inFlight.some((x) => x.id === id)) ms.tracked.delete(id);
  if (ms.intercepts?.length) ms.intercepts = ms.intercepts.filter((x) => s.tick - x.tick < m.interceptTicks);
}

/** Advance missiles; impacts become craters. Old craters fade away. */
export function stepMissiles(s: GameState) {
  const ms = s.missiles;
  if (!ms) return;
  const w = s.t.w, m = CONFIG.missiles;
  stepInterceptions(s, ms);
  for (let i = ms.inFlight.length - 1; i >= 0; i--) {
    const mi = ms.inFlight[i];
    if (s.tick < mi.impactTick) continue;
    ms.inFlight.splice(i, 1);
    // Nuclear water impacts still need an explosion record; they never change water terrain.
    if (s.t.terrain[mi.target] === LAND || mi.kind === "nuke" || mi.kind === "void") { const reach = missileReach(s), kind = mi.kind ?? "conventional"; ms.craters.push({ cell: mi.target, x: (mi.target % w) + 0.5, y: ((mi.target / w) | 0) + 0.5, radius: kind === "void" ? reach.nukeBlastRadius : kind === "nuke" ? reach.nukeCraterRadius : reach.craterRadius, owner: mi.owner, tick: s.tick, kind }); }
    applyBlast(s, mi);
  }
  if (ms.sams?.length) ms.sams = ms.sams.filter((x) => isMine(s, x.owner, x.cell) && s.empires[x.owner]?.alive);
  stepSilos(s, ms);
  if (ms.craters.length) ms.craters = ms.craters.filter((c) => c.kind === "void" || s.tick - c.tick < (c.kind === "nuke" ? m.nukeCraterTicks : m.craterTicks));
  if (ms.exhaustion?.size) for (const [id, v] of ms.exhaustion) {
    const left = v - m.exhaustion.decayPerTick;
    if (left <= 0 || !s.empires[id]?.alive) ms.exhaustion.delete(id); else ms.exhaustion.set(id, left);
  }
}

/** Ground zero: all land in the ordinary missile radius becomes unclaimed, with structures and units erased. */
function applyNukeCore(s: GameState, mi: Missile, ms: MissileState) {
  const w = s.t.w, h = s.t.h, r = mi.kind === "void" ? missileReach(s).nukeBlastRadius : missileReach(s).blastRadius, tx = mi.target % w, ty = (mi.target / w) | 0;
  const core = new Set<number>();
  for (let y = Math.max(0, ty - r); y <= Math.min(h - 1, ty + r); y++) for (let x = Math.max(0, tx - r); x <= Math.min(w - 1, tx + r); x++) {
    const c = y * w + x;
    if (s.t.terrain[c] === LAND && Math.hypot(x - tx, y - ty) <= r) core.add(c);
  }
  if (!core.size) return;
  for (const c of core) {
    if (s.demography) {
      civilianDeaths(s, c, 1);
      const d = s.demography, scars = d.devastation ?? (d.devastation = new Map()), previous = scars.get(c);
      scars.set(c, { start: s.tick, until: mi.kind === "void" ? Number.MAX_SAFE_INTEGER : Math.max(previous?.until ?? 0, s.tick + CONFIG.missiles.nukeCraterTicks), origin: mi.target, attacker: s.empires[mi.owner] });
    }
    if (s.fort) s.fort[c] = 0;
    s.siegeProgress[c] = 0; s.siegeAttacker[c] = -1; s.siegeLast[c] = s.tick;
  }
  if (s.towns && s.townAt) {
    s.towns = s.towns.filter((town) => !core.has(town.cell));
    s.townAt.fill(-1);
    s.towns.forEach((town, i) => { if (s.townAt) s.townAt[town.cell] = i; });
  }
  if (ms.silos) ms.silos = ms.silos.filter((site) => !core.has(site.cell));
  if (ms.sams) ms.sams = ms.sams.filter((site) => !core.has(site.cell));
  for (const d of s.tokens?.divisions ?? []) {
    if (d.ferry || !core.has(d.cell)) continue;
    const pool = s.offensives.find((o) => o.id === d.army && o.from === d.empire) ?? s.empires[d.empire];
    const loss = Math.min(pool?.troops ?? 0, d.strength);
    if (pool) pool.troops = Math.max(0, pool.troops - loss);
    if (d.empire !== mi.owner) recordMilitaryLoss(s, d.empire, loss, mi.owner);
    d.strength = 0;
  }
  for (const g of [...(s.tokens?.garrisons ?? []), ...(s.tokens?.guards ?? [])]) {
    if (!core.has(g.cell)) continue;
    const e = s.empires[g.empire], loss = Math.min(e?.troops ?? 0, g.strength);
    if (e) e.troops = Math.max(0, e.troops - loss);
    if (g.empire !== mi.owner) recordMilitaryLoss(s, g.empire, loss, mi.owner);
    g.strength = 0;
  }
  if (s.tokens) {
    s.tokens.divisions = s.tokens.divisions.filter((d) => d.strength > 0.01);
    s.tokens.garrisons = s.tokens.garrisons.filter((g) => g.strength > 0.01);
    if (s.tokens.guards) s.tokens.guards = s.tokens.guards.filter((g) => g.strength > 0.01);
  }
  for (const c of core) if (s.owner[c] >= 0) releaseCell(s, c);
  if (mi.kind === "void") {
    const cells = ms.voidCells ??= new Set(); for (const c of core) { cells.add(c); s.capitalAt[c] = -1; s.importantAt[c] = -1; }
    for (const [empire, ruler] of (s.leaders?.rulers ?? []).entries()) if (ruler && core.has(ruler.cell)) {
      const e = s.empires[empire];
      if (e) e.troops = Math.max(0, e.troops - ruler.legion.strength);
      ruler.legion.strength = 0; ruler.path = []; ruler.dest = -1;
    }
    for (const leader of s.leaders?.marshals ?? []) if (core.has(leader.cell)) {
      const e = s.empires[leader.empire]; if (e) e.troops = Math.max(0, e.troops - leader.legion.strength);
      leader.legion.strength = 0; leader.path = []; leader.goal = -1;
    }
  }
  if (s.demography) { s.demography.impactRevision = (s.demography.impactRevision ?? 0) + 1; s.demography.revision++; }
  msg(s, `${mi.kind === "void" ? "Permanent void" : "Nuclear ground zero"}: ${core.size} land cells are now unclaimed`);
}

/** Conventional blast: local casualties plus infrastructure damage; friendly countries are spared. */
export function applyBlast(s: GameState, mi: Missile) {
  if (mi.kind === "void") { applyNukeCore(s, mi, missileState(s)); return; }
  const m = CONFIG.missiles, w = s.t.w, h = s.t.h, reach = missileReach(s), r = mi.kind === "nuke" ? reach.nukeBlastRadius : reach.blastRadius, ms = missileState(s);
  const tx = mi.target % w, ty = (mi.target / w) | 0;
  if (mi.target < 0 || mi.target >= s.owner.length || !s.empires[mi.owner]) return;
  const falloff = (c: number) => {
    const d = Math.hypot((c % w) - tx, ((c / w) | 0) - ty);
    return d > r ? 0 : 1 - (d / r) * 0.6;
  };
  // Computer-launched strikes never damage the player country.
  const spared = (o: number) => !CONFIG.aiStrategy.targetPlayer && !s.empires[mi.owner]?.isPlayer && !!s.empires[o]?.isPlayer;
  const hit = new Set<number>(), X = m.exhaustion, toll = new Map<number, number>();
  const bump = (o: number, n: number) => toll.set(o, (toll.get(o) ?? 0) + n);
  let forts = 0, cities = 0;
  for (let y = Math.max(0, ty - r); y <= Math.min(h - 1, ty + r); y++)
    for (let x = Math.max(0, tx - r); x <= Math.min(w - 1, tx + r); x++) {
      const c = y * w + x, f = falloff(c), o = s.owner[c];
      if (f <= 0 || o < 0 || o === mi.owner || isFriendly(s, o, mi.owner) || spared(o)) continue;
      if (mi.kind !== "nuke" && !isAtWar(s, o, mi.owner) && o !== s.owner[mi.target]) continue;
      hit.add(o);
      if (s.demography) {
        civilianDeaths(s, c, 0.3 + 0.4 * Math.max(0, (f-0.4)/0.6));
        const d = s.demography, scars = d.devastation ?? (d.devastation = new Map());
        const previous = scars.get(c);
        scars.set(c, { start: s.tick, until: Math.max(previous?.until ?? 0, s.tick + Math.round(90 + 90*f)), origin: mi.target, attacker: s.empires[mi.owner] });
        const victim = s.empires[o];
        if (victim) { const loss = Math.min(victim.troops, victim.troops / Math.max(1, victim.cells) * 0.04 * f); victim.troops -= loss; recordMilitaryLoss(s, o, loss, mi.owner); }
      }
      if (s.fort?.[c]) { s.fort[c] = 0; forts++; bump(o, X.perFort); }
      if (s.capitalAt[c] >= 0 || s.importantAt[c] >= 0) {
        if (s.siegeAttacker[c] !== mi.owner) { s.siegeProgress[c] = 0; s.siegeAttacker[c] = mi.owner; }
        const cap = CONFIG.citySurrenderLoss * m.siegeCapShare;
        s.siegeProgress[c] = Math.min(65535, Math.max(s.siegeProgress[c], Math.min(cap, s.siegeProgress[c] + m.cityDamage * f)));
        s.siegeLast[c] = s.tick;
        cities++;
        bump(o, X.perCity * f);
      }
    }
  // A strike is an act of war: neutral victims enter the war and strike back.
  for (const o of hit) if (s.empires[o]?.alive && !isAtWar(s, o, mi.owner)) {
    openWar(s, mi.owner, o);
    s.truces?.delete(pk(o, mi.owner));
    msg(s, `${s.empires[o].name} declares war on ${s.empires[mi.owner].name} after a missile strike`);
    if (!s.empires[o].isPlayer) launch(s, o, mi.owner, s.empires[o].troops * 0.3);
  }
  if (s.demography && hit.size) {
    displacePopulation(s, mi.target, r, 0.6, mi.owner, hit);
    s.demography.impactRevision = (s.demography.impactRevision ?? 0)+1;
    s.demography.revision++;
  }
  // Frontline strikes break the line: enemy cells in the blast that touch the attacker's land fall.
  let flips = 0;
  const flipLimit = mi.kind === "nuke" ? 0 : m.frontlineFlips;
  for (let y = Math.max(0, ty - r); y <= Math.min(h - 1, ty + r) && flips < flipLimit; y++)
    for (let x = Math.max(0, tx - r); x <= Math.min(w - 1, tx + r) && flips < flipLimit; x++) {
      const c = y * w + x, o = s.owner[c];
      if (!hit.has(o) || !isAtWar(s, mi.owner, o) || falloff(c) <= 0 || s.capitalAt[c] >= 0 || s.importantAt[c] >= 0) continue;
      const touch = (x > 0 && s.owner[c - 1] === mi.owner) || (x < w - 1 && s.owner[c + 1] === mi.owner) || (y > 0 && s.owner[c - w] === mi.owner) || (y < h - 1 && s.owner[c + w] === mi.owner);
      if (touch && s.empires[mi.owner]?.alive) { capture(s, c, mi.owner); flips++; }
    }
  const enemySite = (x: { cell: number; owner: number }) => x.owner !== mi.owner && !isFriendly(s, x.owner, mi.owner) && (isAtWar(s, x.owner, mi.owner) || x.owner === s.owner[mi.target]) && !spared(x.owner) && falloff(x.cell) > 0;
  const before = (ms.silos?.length ?? 0) + (ms.sams?.length ?? 0);
  for (const x of [...(ms.silos ?? []), ...(ms.sams ?? [])]) if (enemySite(x)) bump(x.owner, X.perSite);
  if (ms.silos) ms.silos = ms.silos.filter((x) => !enemySite(x));
  if (ms.sams) ms.sams = ms.sams.filter((x) => !enemySite(x));
  // Remove losses from the real owning pool as well as its visual unit, so next tick cannot resurrect them.
  for (const o of hit) addExhaustion(s, ms, o, X.perStrike + (toll.get(o) ?? 0));
  for (const d of s.tokens?.divisions ?? []) {
    if (d.ferry || !hit.has(d.empire) || falloff(d.cell) <= 0) continue;
    const army = s.offensives.find(o => o.id === d.army && o.from === d.empire);
    const pool = army ?? s.empires[d.empire];
    const loss = Math.min(pool?.troops ?? 0, d.strength * 0.85 * falloff(d.cell));
    d.strength = Math.max(0, d.strength-loss);
    if (pool) pool.troops = Math.max(0, pool.troops-loss);
    recordMilitaryLoss(s, d.empire, loss, mi.owner);
    d.readiness = Math.max(0, d.readiness - X.readinessHit * falloff(d.cell));
  }
  if (s.combatMode !== "tokens") for (const army of s.offensives) {
    if (!hit.has(army.from)) continue;
    let exposed=0, total=0;
    for (const front of army.fronts) for (const c of front.cells) { total++; exposed+=falloff(c); }
    const loss=army.troops*0.85*exposed/Math.max(1,total);
    army.troops=Math.max(0,army.troops-loss);
    recordMilitaryLoss(s,army.from,loss,mi.owner);
  }
  const hitReserve = (empire: number, cell: number, strength: number) => {
    if (!hit.has(empire) || falloff(cell)<=0) return strength;
    const e = s.empires[empire], loss = Math.min(e?.troops ?? 0, strength*0.85*falloff(cell));
    if (e) e.troops = Math.max(0,e.troops-loss);
    recordMilitaryLoss(s,empire,loss,mi.owner);
    return Math.max(0,strength-loss);
  };
  for (const g of [...(s.tokens?.garrisons ?? []), ...(s.tokens?.guards ?? [])]) g.strength = hitReserve(g.empire,g.cell,g.strength);
  s.leaders?.rulers.forEach((r, empire) => { if (r && !r.ferry) { r.legion.strength=hitReserve(empire,r.cell,r.legion.strength); if (falloff(r.cell)>0 && hit.has(empire)) { r.status="fleeing"; r.path=[]; r.dest=-1; } } });
  for (const g of s.leaders?.marshals ?? []) if (!g.ferry) { g.legion.strength=hitReserve(g.empire,g.cell,g.legion.strength); if (falloff(g.cell)>0 && hit.has(g.empire)) { g.path=[]; g.goal=-1; } }
  if (s.tokens) { s.tokens.divisions=s.tokens.divisions.filter(d=>d.strength>0.01); s.tokens.garrisons=s.tokens.garrisons.filter(g=>g.strength>0.01); }
  const sites = before - (ms.silos?.length ?? 0) - (ms.sams?.length ?? 0);
  if (hit.size) {
    const parts = [cities && `${cities} city${cities > 1 ? " sites" : ""}`, forts && `${forts} forts`, sites && `${sites} launch/SAM site${sites > 1 ? "s" : ""}`].filter(Boolean);
    msg(s, `Missile strike on ${[...hit].map((o) => s.empires[o]?.name).filter(Boolean).join(", ")}${parts.length ? ` damages ${parts.join(", ")}` : ""}`);
  }
  // AI countries answer strikes by raising air defense.
  for (const o of hit) {
    const e = s.empires[o];
    if (e && !e.isPlayer && e.alive && e.troops >= m.samCost * 2) buildSam(s, o, mi.target);
  }
  if (mi.kind === "nuke") {
    applyNukeCore(s, mi, ms);
    for (const o of hit) addExhaustion(s, ms, o, X.max);
  }
}

/** Empires at war with anyone. */

/** Own cells well inside the border (a 9x9 sample all owned); falls back to any own cell. */
function innerCells(s: GameState, by: number): number[] {
  const w = s.t.w, n = s.owner.length, cands: number[] = [];
  for (let c = 0; c < n; c++) {
    if (!isMine(s, by, c)) continue;
    const x = c % w, y = (c / w) | 0;
    let inner = true;
    for (let dy = -4; dy <= 4 && inner; dy += 2) for (let dx = -4; dx <= 4; dx += 2) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= w || yy >= s.t.h || !isMine(s, by, yy * w + xx)) { inner = false; break; }
    }
    if (inner) cands.push(c);
  }
  if (!cands.length) for (let c = 0; c < n; c++) if (isMine(s, by, c)) cands.push(c);
  return cands;
}

/** Build a silo on own land away from the border, in war or peace. Returns a message on failure, or the silo. */
export function buildSilo(s: GameState, by: number): Silo | string {
  const m = CONFIG.missiles, ms = missileState(s), e = s.empires[by];
  if (s.phase !== "play" || !e?.alive) return "Game not running";
  const mine = (ms.silos ??= []).filter((x) => x.owner === by).length;
  if (!e.isPlayer && mine >= CONFIG.aiStructureMax) return `Max ${CONFIG.aiStructureMax} silos`;
  if (mine >= m.siloMax) return `Max ${m.siloMax} silos`; // siloMax is unlimited by default
  if (e.troops < m.siloCost) return `Need ${(m.siloCost * 1000).toLocaleString("en-US")} troops`;
  const goodsBlock = constructionBlock(s, by, CONFIG.goods.siloSteel, CONFIG.goods.siloDollars);
  if (goodsBlock) return goodsBlock;
  const cands = innerCells(s, by);
  if (!cands.length) return "No land for a silo";
  const silo: Silo = { cell: cands[Math.floor(Math.random() * cands.length)], owner: by, next: s.tick };
  ms.silos.push(silo);
  e.troops -= m.siloCost;
  payConstruction(s, by, CONFIG.goods.siloSteel, CONFIG.goods.siloDollars);
  msg(s, `${e.name} builds a missile silo`);
  return silo;
}

/** Build a SAM site. It covers the capital first, then other uncovered cities (or the cell nearest
 * `near`), else inner land. Returns a message on failure, or the site. */
export function buildSam(s: GameState, by: number, near?: number): Sam | string {
  const m = CONFIG.missiles, ms = missileState(s), e = s.empires[by], w = s.t.w;
  if (s.phase !== "play" || !e?.alive) return "Game not running";
  const mine = (ms.sams ??= []).filter((x) => x.owner === by);
  if (!e.isPlayer && mine.length >= CONFIG.aiStructureMax) return `Max ${CONFIG.aiStructureMax} SAM sites`;
  if (mine.length >= m.samMax) return `Max ${m.samMax} SAM sites`;
  if (e.troops < m.samCost) return `Need ${(m.samCost * 1000).toLocaleString("en-US")} troops`;
  const goodsBlock = constructionBlock(s, by, CONFIG.goods.samSteel, CONFIG.goods.samDollars);
  if (goodsBlock) return goodsBlock;
  const dist = (a: number, b: number) => Math.hypot((a % w) - (b % w), ((a / w) | 0) - ((b / w) | 0));
  const covered = (c: number) => mine.some((x) => dist(x.cell, c) <= missileReach(s).samRange * 0.6);
  const cities: number[] = [];
  if (s.capital[by] >= 0 && s.owner[s.capital[by]] === by) cities.push(s.capital[by]);
  for (let c = 0; c < s.owner.length; c++) if (s.owner[c] === by && c !== s.capital[by] && (s.capitalAt[c] >= 0 || s.importantAt[c] >= 0)) cities.push(c);
  if (near !== undefined) cities.sort((a, b) => dist(a, near) - dist(b, near));
  let cell = cities.find((c) => !covered(c)) ?? -1;
  if (cell < 0) {
    // Unlimited sites: prefer uncovered land, but allow stacking extra sites once everything is covered.
    let cands = innerCells(s, by).filter((c) => !covered(c));
    if (!cands.length) cands = innerCells(s, by);
    if (!cands.length) return "No land for a SAM site";
    cell = cands[Math.floor(Math.random() * cands.length)];
  }
  const sam: Sam = { cell, owner: by, next: s.tick };
  ms.sams.push(sam);
  e.troops -= m.samCost;
  payConstruction(s, by, CONFIG.goods.samSteel, CONFIG.goods.samDollars);
  msg(s, `${e.name} builds a SAM site`);
  return sam;
}

export function setAutoMissiles(s: GameState, by: number, on: boolean) {
  const ms = missileState(s);
  ms.auto ??= new Set();
  if (on) ms.auto.add(by); else ms.auto.delete(by);
}

/** Target for `by`: nearest enemy division near its land, else an enemy cell touching its land, else
 * (enemies across the water) an enemy city or any enemy cell. */
export function frontTarget(s: GameState, by: number, from: number, only?: Iterable<number>): number {
  const w = s.t.w, enemies = new Set<number>(only ?? []);
  if (!only) for (const [a, b] of currentWars(s)) { if (a === by) enemies.add(b); if (b === by) enemies.add(a); }
  if (!enemies.size) return -1;
  const fx = from % w, fy = (from / w) | 0;
  const nearMine = (c: number) => {
    const x = c % w, y = (c / w) | 0;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx >= 0 && yy >= 0 && xx < w && yy < s.t.h && s.owner[yy * w + xx] === by) return true;
    }
    return false;
  };
  let best = -1, bd = Infinity;
  for (const d of s.tokens?.divisions ?? []) {
    if (!enemies.has(d.empire) || !nearMine(d.cell)) continue;
    const dd = Math.hypot((d.cell % w) - fx, ((d.cell / w) | 0) - fy);
    if (dd < bd) { bd = dd; best = d.cell; }
  }
  if (best >= 0) return best;
  const opts: number[] = [], cities: number[] = [], any: number[] = [];
  for (let c = 0; c < s.owner.length; c++) {
    if (!enemies.has(s.owner[c])) continue;
    const x = c % w, y = (c / w) | 0;
    if ((x > 0 && s.owner[c - 1] === by) || (x < w - 1 && s.owner[c + 1] === by) || (y > 0 && s.owner[c - w] === by) || (y < s.t.h - 1 && s.owner[c + w] === by)) opts.push(c);
    else if (s.capitalAt[c] >= 0 || s.importantAt[c] >= 0) cities.push(c);
    else if (!opts.length) any.push(c);
  }
  const pool = opts.length ? opts : cities.length ? cities : any;
  return pool.length ? pool[Math.floor(Math.random() * pool.length)] : -1;
}

function stepSilos(s: GameState, ms: MissileState) {
  if (!ms.silos?.length) return;
  ms.silos = ms.silos.filter((x) => isMine(s, x.owner, x.cell) && s.empires[x.owner]?.alive);
  if (!ms.auto?.size) return;
  for (const silo of ms.silos) {
    if (!ms.auto.has(silo.owner) || s.tick < silo.next) continue;
    if (s.empires[silo.owner].troops < CONFIG.missiles.cost) continue;
    const foes = enemiesOf(s, silo.owner);
    let t = foes.length ? nationwideTarget(s, silo.owner, foes) : -1;
    if (t < 0) t = frontTarget(s, silo.owner, silo.cell);
    if (t < 0) continue;
    silo.next = s.tick + CONFIG.missiles.siloFireEvery;
    launchMissile(s, silo.owner, t, silo.cell);
  }
}

/** Enemies of `by` in current wars. */
function enemiesOf(s: GameState, by: number): number[] {
  const out = new Set<number>();
  for (const [a, b] of currentWars(s)) { if (a === by) out.add(b); if (b === by) out.add(a); }
  return [...out];
}

/** Ready hostile interceptors whose engagement zone covers a cell (what a strike there must saturate). */
export function defendersAt(s: GameState, by: number, cell: number): number {
  const m = CONFIG.missiles, w = s.t.w;
  let n = 0;
  for (const sam of s.missiles?.sams ?? []) {
    if (sam.owner === by || isAllied(s, sam.owner, by)) continue;
    if (Math.hypot((sam.cell % w) - (cell % w), ((sam.cell / w) | 0) - ((cell / w) | 0)) > missileReach(s).samRange) continue;
    n += samAmmo(sam) > 0 || s.tick >= sam.next ? Math.max(1, samAmmo(sam)) : 0;
  }
  return n;
}

/** Enemies an AI may strike; the player is a valid target when CONFIG.aiStrategy.targetPlayer is on. */
const aiTargets = (s: GameState, by: number) => enemiesOf(s, by).filter((x) => CONFIG.aiStrategy.targetPlayer || !s.empires[x]?.isPlayer);

/** Nationwide strike target against `foes`: the enemy capital most often (CONFIG.missiles.targeting.capital), then
 * strategic infrastructure anywhere in the country (secondary cities, towns, SAM sites, silos), else deep interior
 * land away from `by`'s border. An empty tier falls through to the next; -1 when nothing is found. */
export function nationwideTarget(s: GameState, by: number, foes: Iterable<number>, random: () => number = Math.random): number {
  const foeSet = new Set(foes), T = CONFIG.missiles.targeting;
  if (!foeSet.size) return -1;
  const pick = (a: number[]) => a[Math.min(a.length - 1, Math.floor(random() * a.length))];
  const capitals = () => {
    const out: number[] = [];
    for (const f of foeSet) { const c = s.capital[f]; if (c >= 0 && s.owner[c] === f) out.push(c); }
    return out;
  };
  const infrastructure = () => {
    const out: number[] = [], ms = s.missiles;
    for (const e of s.empires) {
      const c = s.capital[e.id];
      if (c >= 0 && foeSet.has(s.owner[c]) && s.owner[c] !== e.id) out.push(c); // captured capitals they now hold
      for (const city of s.importantCities[e.id] ?? []) if (city.cell >= 0 && foeSet.has(s.owner[city.cell])) out.push(city.cell);
    }
    for (const t of s.towns ?? []) if (foeSet.has(s.owner[t.cell])) out.push(t.cell);
    for (const x of ms?.sams ?? []) if (foeSet.has(x.owner) && foeSet.has(s.owner[x.cell])) out.push(x.cell);
    for (const x of ms?.silos ?? []) if (foeSet.has(x.owner) && foeSet.has(s.owner[x.cell])) out.push(x.cell);
    return out;
  };
  const interior = (): number => {
    const w = s.t.w, h = s.t.h, n = s.owner.length, r = T.interiorDepth;
    const deep = (c: number) => {
      const x = c % w, y = (c / w) | 0;
      for (let dy = -r; dy <= r; dy += r) for (let dx = -r; dx <= r; dx += r) {
        const xx = x + dx, yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < w && yy < h && s.owner[yy * w + xx] === by) return false;
      }
      return true;
    };
    for (let k = 0; k < T.interiorSamples; k++) {
      const c = Math.floor(random() * n);
      if (foeSet.has(s.owner[c]) && deep(c)) return c;
    }
    // Small countries: sample around their cities instead of the whole map.
    const anchors = [...capitals(), ...infrastructure()];
    for (let k = 0; k < T.interiorSamples && anchors.length; k++) {
      const a = pick(anchors), ang = random() * Math.PI * 2, d = random() * T.interiorRadius;
      const x = Math.round((a % w) + Math.cos(ang) * d), y = Math.round(((a / w) | 0) + Math.sin(ang) * d);
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const c = y * w + x;
      if (foeSet.has(s.owner[c]) && deep(c)) return c;
    }
    return -1;
  };
  const roll = random();
  const order = roll < T.capital ? [capitals, infrastructure, interior] : roll < T.capital + T.infrastructure ? [infrastructure, capitals, interior] : [interior, infrastructure, capitals];
  for (const tier of order) {
    const got = tier();
    if (typeof got === "number") { if (got >= 0) return got; }
    else if (got.length) return pick(got);
  }
  return -1;
}

/** Strike target for an AI: join an ally's (or its own) recent plan against a shared enemy; else a nationwide
 * target (capital first, then infrastructure, then deep interior), falling back to the front. */
export function strikeTarget(s: GameState, by: number, random: () => number = Math.random): { target: number; foe: number; joined: boolean } | null {
  const foes = aiTargets(s, by), ms = s.missiles;
  if (!foes.length) return null;
  const planTicks = CONFIG.missiles.ai.planTicks;
  const plan = ms?.plans?.find((p) => s.tick - p.tick <= planTicks && foes.includes(p.foe) && (p.by === by || isAllied(s, p.by, by)) && s.owner[p.target] === p.foe);
  if (plan) return { target: plan.target, foe: plan.foe, joined: plan.by !== by };
  const foeSet = new Set(foes);
  const from = launchCell(s, by) >= 0 ? launchCell(s, by) : (ms?.silos?.find((x) => x.owner === by)?.cell ?? -1);
  if (from < 0) return null;
  let t = nationwideTarget(s, by, foes, random);
  if (t < 0 && from >= 0) t = frontTarget(s, by, from, foeSet);
  return t >= 0 && foeSet.has(s.owner[t]) ? { target: t, foe: s.owner[t], joined: false } : null;
}

/** AI missile doctrine, run on each AI think. In peacetime it arms slowly when rich (silos, and SAM sites once
 * a rival has missiles); at war it builds faster, raises air defense against enemies that can strike, and fires
 * coordinated strikes — every ready silo at one target, sized to saturate its air defense. Never at the player. */
export function aiMissiles(s: GameState, by: number, random: () => number = Math.random) {
  const e = s.empires[by], m = CONFIG.missiles, ai = m.ai;
  if (!e?.alive || e.isPlayer || s.phase !== "play" || e.cells <= 0) return;
  const foes = enemiesOf(s, by), peace = !foes.length;
  const reserve = Math.max(ai.reserveTroops, capOf(e) * (peace ? ai.peaceReserveShare : ai.reserveShare));
  const pace = peace ? ai.peaceBuildMult : 1;
  const ms = s.missiles;
  const mySams = ms?.sams?.filter((x) => x.owner === by).length ?? 0;
  const threat = !!ms && (peace
    ? !!ms.silos?.some((x) => x.owner !== by && !isAllied(s, x.owner, by))
    : !!(ms.silos?.some((x) => foes.includes(x.owner)) || ms.inFlight.some((x) => foes.includes(x.owner))));
  if (threat && mySams < m.samMax && e.troops >= m.samCost + reserve && random() < ai.samChance * pace) buildSam(s, by);
  const mySilos = () => s.missiles?.silos?.filter((x) => x.owner === by) ?? [];
  const siloCap = peace ? ai.peaceSiloMax : m.siloMax;
  if (mySilos().length < siloCap && e.troops >= m.siloCost + reserve && random() < ai.siloChance * pace * (0.5 + e.personality.aggression)) buildSilo(s, by);
  if (!aiTargets(s, by).length) return;
  const ready = mySilos().filter((x) => s.tick >= x.next);
  // Strategic, not constant: one strike per country every strikeGapTicks at most.
  const last = ms?.lastLaunch.get(by);
  if (last !== undefined && s.tick - last < ai.strikeGapTicks) return;
  if (!ready.length || random() >= ai.strikeChance) return;
  const pick = strikeTarget(s, by, random);
  if (!pick) return;
  const afford = Math.floor(Math.max(0, e.troops - reserve) / m.cost);
  const need = Math.min(ai.maxPerStrike, defendersAt(s, by, pick.target) + 1);
  const n = Math.min(ready.length, need, afford);
  if (n <= 0) return;
  for (const silo of ready.slice(0, n)) { silo.next = s.tick + m.siloFireEvery; fire(s, by, pick.target, silo.cell); }
  const st = missileState(s);
  st.plans = (st.plans ?? []).filter((p) => s.tick - p.tick <= ai.planTicks && p.by !== by);
  st.plans.push({ by, foe: pick.foe, target: pick.target, tick: s.tick });
  const foe = s.empires[pick.foe]?.name ?? "the enemy";
  msg(s, pick.joined ? `${e.name} joins an allied missile strike on ${foe}` : `${e.name} fires ${n > 1 ? `a ${n}-missile strike` : "a missile"} at ${foe}`);
}

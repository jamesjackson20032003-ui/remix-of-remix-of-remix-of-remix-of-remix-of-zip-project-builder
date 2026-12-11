import type { GameState } from "./state";
import { rebuildCapitalIndex } from "./state";
import { rebuildFlowBorder } from "./flow";
import { swapLeaders } from "./leaders";

/**
 * Take control of another living country mid-game without resetting the map.
 * Every empire-ID reference is swapped between slot 0 (the player convention) and `target`,
 * so the country you leave keeps its land, armies and treaties and is played by the AI.
 */
export function switchCountry(s: GameState, target: number): string | null {
  if (s.phase !== "play" && s.phase !== "lost") return "Countries can only be switched during play or after defeat";
  const e = s.empires[target];
  if (!e?.alive || e.cells <= 0) return "That country has no land left";
  if (s.spectator) return "Leave spectator mode by starting a new game";
  if (target === 0) return null;
  const a = 0, b = target;
  const sw = (x: number) => (x === a ? b : x === b ? a : x);
  const pk = (k: number) => { const x = sw(Math.floor(k / 4096)), y = sw(k % 4096); return Math.min(x, y) * 4096 + Math.max(x, y); };
  const fk = (k: number) => sw(Math.floor(k / 4096)) * 4096 + sw(k % 4096);
  const swapArr = <T,>(arr: { [i: number]: T } | undefined) => { if (!arr) return; const t = arr[a]; arr[a] = arr[b]; arr[b] = t; };
  const pairSet = (set: Set<number> | undefined) => set && new Set([...set].map(pk));
  const pairMap = <V,>(m: Map<number, V> | undefined, key = pk) => m && new Map([...m].map(([k, v]) => [key(k), v] as [number, V]));
  const idMap = <V,>(m: Map<number, V> | undefined) => m && new Map([...m].map(([k, v]) => [sw(k), v] as [number, V]));
  const idRec = <V,>(r: Record<number, V> | undefined) => { if (!r) return r; const o: Record<number, V> = {}; for (const k in r) o[sw(Number(k))] = r[k]; return o; };

  swapArr(s.empires);
  for (const arr of [s.capital, s.capitalCities, s.importantCities, s.peakCells, s.lastLost, s.flow.surge,
    s.treasury.coins, s.treasury.fatigue, s.treasury.rate, s.treasury.cap, s.treasury.broke, s.cultures?.core] as { [i: number]: unknown }[]) swapArr(arr);
  for (const group of [s.goods.stock, s.goods.produced, s.goods.consumed]) for (const arr of Object.values(group)) swapArr(arr);
  if (s.goods.market) {
    for (const arr of Object.values(s.goods.market.inventory)) swapArr(arr);
    swapArr(s.goods.market.voidNukes);
    for (const offer of s.goods.market.offers) if (offer.seller >= 0) offer.seller = sw(offer.seller);
  }
  for (const arr of [s.owner, s.siegeAttacker, s.flow.takenFrom]) for (let i = 0; i < arr.length; i++) arr[i] = sw(arr[i]);

  s.allies = pairSet(s.allies)!; s.naps = pairSet(s.naps)!; s.defensivePacts = pairSet(s.defensivePacts)!;
  // Reputation is per country ID; without this the new player inherited the old country's score.
  if (s.trust) s.trust = idMap(s.trust)!;
  s.wars = pairMap(s.wars)!; if (s.godWarUntil) s.godWarUntil = pairMap(s.godWarUntil)!; if (s.truces) s.truces = pairMap(s.truces)!;
  s.treasury.attack = pairMap(s.treasury.attack, fk)!; s.treasury.defense = pairMap(s.treasury.defense, fk)!; s.treasury.border = pairMap(s.treasury.border, fk)!;
  if (s.overlord) s.overlord = new Map([...s.overlord].map(([p, l]) => [sw(p), sw(l)]));
  if (s.peaceWars) s.peaceWars = new Map([...s.peaceWars].map(([key, war]) => [pk(key), { land: Object.fromEntries(Object.entries(war.land).map(([id, n]) => [sw(Number(id)), n])), casualties: Object.fromEntries(Object.entries(war.casualties).map(([id, n]) => [sw(Number(id)), n])), owners: new Map([...war.owners].map(([cell, id]) => [cell, sw(id)])), ...(war.lastActive !== undefined ? { lastActive: war.lastActive } : {}) }]));
  for (const r of s.reparations ?? []) { r.from = sw(r.from); r.to = sw(r.to); }
  // Treaty offers were addressed to the old player; they lapse on switching.
  s.proposals?.clear(); s.proposalCooldowns?.clear();
  delete s.pendingTreaty;

  for (const em of s.empires) if (em.origAllies) em.origAllies = em.origAllies.map(sw);
  for (const o of s.offensives) { o.from = sw(o.from); if (o.target >= 0) o.target = sw(o.target); }
  for (const f of s.fleets) { f.empire = sw(f.empire); if (f.target !== undefined && f.target >= 0) f.target = sw(f.target); }
  for (const p of s.pockets) p.empire = sw(p.empire);
  for (const t of s.towns ?? []) { t.owner = sw(t.owner); t.founder = sw(t.founder); }

  const tk = s.tokens;
  if (tk) {
    for (const d of tk.divisions) d.empire = sw(d.empire);
    for (const g of [...tk.garrisons, ...(tk.guards ?? [])]) { g.empire = sw(g.empire); if (g.enemy >= 0) g.enemy = sw(g.enemy); }
    for (const d of tk.bases ?? []) d.empire = sw(d.empire);
    for (const c of tk.convoys ?? []) c.empire = sw(c.empire);
    if (tk.aiNext) tk.aiNext = idRec(tk.aiNext)!; if (tk.surge) tk.surge = idRec(tk.surge)!; if (tk.pocketTick) tk.pocketTick = idRec(tk.pocketTick)!;
    if (tk.pockets) { tk.pockets = idRec(tk.pockets)!; }
    delete tk.supply; delete tk.garrisonKey; delete tk.baseKey; delete tk.guardTick;
  }
  const ms = s.missiles;
  if (ms) {
    for (const m of ms.inFlight) m.owner = sw(m.owner);
    for (const x of [...ms.craters, ...(ms.silos ?? []), ...(ms.sams ?? []), ...(ms.intercepts ?? [])]) x.owner = sw(x.owner);
    for (const i of ms.interceptors ?? []) { i.owner = sw(i.owner); i.missile.owner = sw(i.missile.owner); }
    for (const p of ms.plans ?? []) { p.by = sw(p.by); p.foe = sw(p.foe); }
    ms.lastLaunch = idMap(ms.lastLaunch)!; if (ms.exhaustion) ms.exhaustion = idMap(ms.exhaustion)!;
    if (ms.auto) ms.auto = new Set([...ms.auto].map(sw));
  }

  swapLeaders(s, a, b);
  s.empires.forEach((em, id) => { em.id = id; em.isPlayer = id === 0; });
  s.flow.target = null;
  rebuildCapitalIndex(s);
  rebuildFlowBorder(s);
  s.flow.revision++;
  s.phase = "play";
  return null;
}

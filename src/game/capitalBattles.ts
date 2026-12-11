import { civilianDeaths, displacePopulation } from "./demographics";
import { CONFIG } from "./config";
import type { GameState } from "./state";
import { supplyFromGrid, type SupplyResult } from "./gridAnalysis";
import { courtDefense } from "./leaders";

export function capitalOccupied(s: GameState, id: number): boolean {
  const cell = s.capital[id];
  return cell >= 0 && s.owner[cell] !== id;
}

/** How many of a country's own major cities (besides its capital) are held by someone else. */
export function importantCitiesOccupied(s: GameState, id: number): number {
  let n = 0;
  for (const city of s.importantCities[id] ?? []) if (city.cell >= 0 && s.owner[city.cell] !== id) n++;
  return n;
}

export function importantCityOccupied(s: GameState, id: number): boolean {
  return importantCitiesOccupied(s, id) > 0;
}

/** Each occupied major city applies half the recruitment or expansion penalty of a capital. */
export function cityOperationsMultiplier(s: GameState, id: number, capitalMultiplier: number): number {
  let multiplier = capitalOccupied(s, id) ? capitalMultiplier : 1;
  const lost = importantCitiesOccupied(s, id);
  for (let k = 0; k < lost; k++) multiplier *= 1 - (1 - capitalMultiplier) * CONFIG.importantCityStrength;
  return multiplier;
}

/** Fortifications remain at the original city, including when it is occupied. */
export function cityDefense(s: GameState, cell: number): number {
  const id = s.capitalAt[cell];
  if (id >= 0) return CONFIG.capitalDefenseMult * courtDefense(s, cell);
  if (s.importantAt[cell] >= 0) return (1 + (CONFIG.capitalDefenseMult - 1) * CONFIG.importantCityStrength) * courtDefense(s, cell);
  return 1;
}

/** Cities hold a fixed garrison (CONFIG.cityGarrison) that never grows or shrinks.
 * A city is untakeable while its holder still has armed forces; sieges inflict
 * losses and every CONFIG.citySurrenderLoss lost gives a CONFIG.citySurrenderChance surrender roll. */
export function canTakeCity(s: GameState, cell: number, attacker: number, strength: number, _defense: number, random: () => number = Math.random): boolean {
  const capital = s.capitalAt[cell];
  const important = s.importantAt[cell];
  if (capital < 0 && important < 0) return true;
  const holder = s.empires[s.owner[cell]];
  if (!holder || !holder.alive || holder.troops < 1) return true; // all armed forces destroyed
  if (strength <= 0) return false;
  if (s.siegeAttacker[cell] !== attacker || s.tick - s.siegeLast[cell] > 20) {
    s.siegeProgress[cell] = 0;
    s.siegeAttacker[cell] = attacker;
  }
  if (s.siegeLast[cell] === s.tick) return false; // one assault per city per tick
  s.siegeLast[cell] = s.tick;
  if (s.siegeProgress[cell] > 0) {
    civilianDeaths(s, cell, 0.00003);
    displacePopulation(s, cell, 2, 0.08, attacker);
  }
  const loss = Math.max(1, Math.round(Math.min(strength, CONFIG.cityGarrison) * CONFIG.citySiegeLossRate));
  const total = s.siegeProgress[cell] + loss;
  if (total < CONFIG.citySurrenderLoss) { s.siegeProgress[cell] = total; return false; }
  s.siegeProgress[cell] = total - CONFIG.citySurrenderLoss;
  return random() < CONFIG.citySurrenderChance;
}

/** Optional background runner for the supply scan (set by the game screen). Returns
 * true when it took the request; the result is applied later via `applyCitySupply`. */
export const supplyOffload = new WeakMap<GameState, (s: GameState) => boolean>();

/** Town cells/owners and capital slots: the non-grid inputs of a supply scan. */
export function supplyInputs(s: GameState) {
  const towns = s.towns ?? [];
  return {
    townCells: Int32Array.from(towns, (t) => t.cell),
    townOwners: Int32Array.from(towns, (t) => t.owner),
    capitals: Int32Array.from(s.empires, (e) => s.capital[e.id] ?? -1),
  };
}

/** Find the largest friendly region as the country's remaining logistical base (debug view only;
 * cut-off land has no gameplay effect — there is no encirclement). */
export function updateCitySupply(s: GameState) {
  const { townCells, townOwners, capitals } = supplyInputs(s);
  applyCitySupply(s, supplyFromGrid(s.owner, s.t.w, s.t.h, s.t.river, s.t.ford, townCells, townOwners, capitals));
}

/** Write a supply scan into the state. With `snapshot` (the grid the scan saw), cells that
 * changed hands since count as supplied by their new owner until the next scan. */
export function applyCitySupply(s: GameState, r: SupplyResult, snapshot?: Int16Array) {
  const n = s.t.w * s.t.h;
  if (r.supplied.length !== n) return;
  const owner = s.owner, supplied = s.supplied;
  for (let c = 0; c < n; c++) {
    const id = owner[c];
    supplied[c] = id < 0 ? 0 : snapshot && snapshot[c] !== id ? 1 : r.supplied[c];
  }
}

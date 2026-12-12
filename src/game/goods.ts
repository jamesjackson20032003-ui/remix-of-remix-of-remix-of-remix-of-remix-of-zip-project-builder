// Strategic goods, shortages and the dollar global market. Pure simulation, no DOM.
import { CONFIG } from "./config";
import { currentWars, isAtWar, msg, type GameState } from "./state";
import { citiesOf, ensure as ensureTreasury } from "./treasury";
import { buyEquipment, createEquipmentMarket, rotateMarket, useEquipment, type EquipmentMarket } from "./equipmentMarket";
import { MARKET_ITEMS } from "./marketCatalog";

export const GOODS = ["arms", "fuel", "steel"] as const;
export type Good = (typeof GOODS)[number];
export type GoodSide = "buy" | "sell";
export type GoodAmounts = Record<Good, number[]>;

export interface GoodsState {
  stock: GoodAmounts;
  produced: GoodAmounts;
  consumed: GoodAmounts;
  prices: Record<Good, number>;
  market: EquipmentMarket;
}

const emptyAmounts = (): GoodAmounts => ({ arms: [], fuel: [], steel: [] });
export function createGoods(): GoodsState {
  return { stock: emptyAmounts(), produced: emptyAmounts(), consumed: emptyAmounts(), prices: { ...CONFIG.goods.basePrice }, market: createEquipmentMarket() };
}

const goodsChecked = new WeakMap<GoodsState, number>();
export function ensureGoods(s: GameState): GoodsState {
  // Combat asks for stocks per cell fought over; only re-check when the country list changes.
  if (s.goods && s.treasury && goodsChecked.get(s.goods) === s.empires.length) return s.goods;
  s.goods ??= createGoods();
  ensureTreasury(s);
  for (const e of s.empires) for (const good of GOODS) {
    if (s.goods.stock[good][e.id] === undefined) s.goods.stock[good][e.id] = 20 + e.cells * CONFIG.goods.startPerCell[good];
    s.goods.produced[good][e.id] ??= 0;
    s.goods.consumed[good][e.id] ??= 0;
  }
  goodsChecked.set(s.goods, s.empires.length);
  return s.goods;
}

export const stockOf = (s: GameState, id: number, good: Good) => ensureGoods(s).stock[good][id] ?? 0;
export const armsMultiplier = (s: GameState, id: number) => stockOf(s, id, "arms") > 0 ? 1 : CONFIG.goods.armsShortage;
export const fuelMultiplier = (s: GameState, id: number) => stockOf(s, id, "fuel") > 0 ? 1 : CONFIG.goods.fuelShortage;

/** A construction consumes steel and dollars; its ordinary troop requirement remains unchanged. */
export function constructionBlock(s: GameState, id: number, steel: number, dollars: number): string | null {
  ensureGoods(s);
  if (stockOf(s, id, "steel") < steel) return `Need ${steel.toLocaleString("en-US")} steel`;
  if ((s.treasury.coins[id] ?? 0) < dollars) return `Need $${dollars.toLocaleString("en-US")}`;
  return null;
}
export function payConstruction(s: GameState, id: number, steel: number, dollars: number): boolean {
  if (constructionBlock(s, id, steel, dollars)) return false;
  s.goods.stock.steel[id] -= steel;
  s.treasury.coins[id] -= dollars;
  return true;
}

/** Immediate spot-market order. Buying pays a 5% spread; selling receives 95% of spot. */
export function marketOrder(s: GameState, id: number, good: Good, amount: number, side: GoodSide): string {
  const g = ensureGoods(s), e = s.empires[id];
  if (!e?.alive || s.phase !== "play") return "Market unavailable";
  if (!GOODS.includes(good) || !Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) return "Choose a valid amount";
  amount = Math.floor(amount);
  if (amount < 1 || (side !== "buy" && side !== "sell")) return "Choose a valid amount";
  const unit = g.prices[good] * (side === "buy" ? 1.05 : 0.95);
  const partner = s.empires.find(other => other.alive && other.id !== id && !isAtWar(s, id, other.id) && (side === "buy" ? (g.stock[good][other.id] ?? 0) >= amount : (s.treasury.coins[other.id] ?? 0) >= amount * unit));
  if (!partner) return "No peaceful country can fill this order";
  if (side === "buy") {
    const cost = amount * unit;
    if ((s.treasury.coins[id] ?? 0) < cost) return `Need $${Math.ceil(cost).toLocaleString("en-US")}`;
    s.treasury.coins[id] -= cost;
    g.stock[good][id] = (g.stock[good][id] ?? 0) + amount;
    g.stock[good][partner.id] = (g.stock[good][partner.id] ?? 0) - amount;
    s.treasury.coins[partner.id] = (s.treasury.coins[partner.id] ?? 0) + cost;
  } else {
    if ((g.stock[good][id] ?? 0) < amount) return `Not enough ${good}`;
    g.stock[good][id] -= amount;
    s.treasury.coins[id] = (s.treasury.coins[id] ?? 0) + amount * unit;
    s.treasury.coins[partner.id] -= amount * unit;
    g.stock[good][partner.id] = (g.stock[good][partner.id] ?? 0) + amount;
  }
  return `${side === "buy" ? "Bought" : "Sold"} ${amount.toLocaleString("en-US")} ${good} for $${Math.round(amount * unit).toLocaleString("en-US")}`;
}

/** Bilateral sale: the recipient pays the seller directly. Zero price makes a gift. */
export function directTrade(s: GameState, from: number, to: number, good: Good, amount: number, price: number): string {
  const g = ensureGoods(s), seller = s.empires[from], buyer = s.empires[to];
  if (!seller?.alive || !buyer?.alive || from === to) return "Choose another living country";
  if (s.phase !== "play" || isAtWar(s, from, to)) return "Trade requires peace";
  if (!GOODS.includes(good) || !Number.isInteger(amount) || amount < 1 || amount > 1_000_000 || !Number.isFinite(price) || price < 0 || price > 1_000_000) return "Choose a valid offer";
  if ((g.stock[good][from] ?? 0) < amount) return `Not enough ${good}`;
  const total = amount * price;
  if ((s.treasury.coins[to] ?? 0) < total) return `${buyer.name} cannot pay $${Math.ceil(total).toLocaleString("en-US")}`;
  g.stock[good][from] -= amount;
  g.stock[good][to] = (g.stock[good][to] ?? 0) + amount;
  s.treasury.coins[to] -= total;
  s.treasury.coins[from] = (s.treasury.coins[from] ?? 0) + total;
  msg(s, `${seller.name} sells ${amount} ${good} to ${buyer.name}`);
  return `Sent ${amount.toLocaleString("en-US")} ${good} to ${buyer.name} for $${Math.round(total).toLocaleString("en-US")}`;
}

/** Capturing a fortified city raids a small share of the defender's stockpiles. */
export function plunderGoods(s: GameState, loser: number, captor: number, capital: boolean) {
  if (loser < 0 || captor < 0) return;
  const g = ensureGoods(s), share = capital ? 0.15 : 0.05;
  for (const good of GOODS) {
    const take = (g.stock[good][loser] ?? 0) * share;
    g.stock[good][loser] -= take;
    g.stock[good][captor] = (g.stock[good][captor] ?? 0) + take;
  }
}

function consume(g: GoodsState, id: number, good: Good, demand: number) {
  const used = Math.min(g.stock[good][id] ?? 0, demand);
  g.stock[good][id] = (g.stock[good][id] ?? 0) - used;
  g.consumed[good][id] = used;
}

/** Runs once per second. Production and consumption are country totals, never grid scans. */
export function stepGoods(s: GameState) {
  const g = ensureGoods(s);
  rotateMarket(s);
  if (s.tick % CONFIG.ticksPerSec !== 0) return;
  const wars = currentWars(s), warCount = new Array<number>(s.empires.length).fill(0);
  for (const [a, b] of wars) { warCount[a]++; warCount[b]++; }
  for (const e of s.empires) {
    if (!e.alive) continue;
    const id = e.id, cities = citiesOf(s, id);
    const production: Record<Good, number> = {
      arms: cities * 0.8 + e.cells * 0.004,
      fuel: cities * 0.25 + e.cells * 0.002,
      steel: cities * 0.5 + e.cells * 0.003,
    };
    const active = s.offensives.filter((o) => o.from === id && o.troops > 0);
    const deployed = active.reduce((sum, o) => sum + o.troops, 0);
    const fleets = s.fleets.filter((f) => f.empire === id && f.troops > 0).length;
    const atWar = (warCount[id] ?? 0) > 0;
    for (const good of GOODS) {
      g.produced[good][id] = production[good];
      g.stock[good][id] = (g.stock[good][id] ?? 0) + production[good];
      g.consumed[good][id] = 0;
    }
    if (atWar) {
      consume(g, id, "arms", 0.2 * (warCount[id] ?? 0) + deployed * 0.0003);
      consume(g, id, "fuel", 0.05 * (warCount[id] ?? 0) + active.length * 0.03 + fleets * 0.1);
    }
  }
  // Prices follow global wartime demand versus production, moving gradually to avoid jumps.
  for (const good of GOODS) {
    let supply = 0, demand = 0;
    for (const e of s.empires) if (e.alive) {
      supply += g.produced[good][e.id] ?? 0;
      demand += g.consumed[good][e.id] ?? 0;
    }
    const pressure = Math.max(-0.35, Math.min(0.75, (demand - supply) / Math.max(1, supply)));
    const target = CONFIG.goods.basePrice[good] * (1 + pressure);
    g.prices[good] += (target - g.prices[good]) * 0.15;
  }
  // AI keeps a small reserve, sells large surpluses and buys critical shortages.
  for (const e of s.empires) {
    if (!e.alive || e.isPlayer) continue;
    const offer = g.market.offers.find(o => {
      const item = MARKET_ITEMS.find(i => i.id === o.item);
      return item && !item.reserve && o.seller !== e.id && o.remaining > 0 && !isAtWar(s, e.id, o.seller) && (s.treasury.coins[e.id] ?? 0) >= o.price * 2 &&
        ((item.arms > 0 && (g.stock.arms[e.id] ?? 0) < 20) || (item.fuel > 0 && (g.stock.fuel[e.id] ?? 0) < 20));
    });
    if (offer) { buyEquipment(s, e.id, offer.id); useEquipment(s, e.id, offer.item); }
    for (const item of MARKET_ITEMS) if (!item.reserve && (g.market.inventory[item.id]?.[e.id] ?? 0) > 0 && ((item.arms && (g.stock.arms[e.id] ?? 0) < 20) || (item.fuel && (g.stock.fuel[e.id] ?? 0) < 20) || (item.steel && (g.stock.steel[e.id] ?? 0) < 20))) useEquipment(s, e.id, item.id);
    for (const good of GOODS) {
      const stock = g.stock[good][e.id] ?? 0;
      if (stock > 250) marketOrder(s, e.id, good, Math.floor(stock - 200), "sell");
      else if ((warCount[e.id] ?? 0) > 0 && good !== "steel" && stock < 20) marketOrder(s, e.id, good, 40, "buy");
    }
  }
}

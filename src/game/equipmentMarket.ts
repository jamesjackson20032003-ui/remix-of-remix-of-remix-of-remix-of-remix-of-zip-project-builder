import { MARKET_ITEMS, itemName, type ReserveKind } from "./marketCatalog";
import { ensureGoods } from "./goods";
import { isAtWar, type GameState } from "./state";

export const MARKET_PERIOD = 60;
export const VOID_CHANCE = 0.001;
export const VOID_PRICE = 100_000_000;
export const VOID_RESERVES = 50;
export interface MarketOffer { id: string; item: string; seller: number; price: number; remaining: number }
export interface EquipmentMarket {
  rotation: number; nextTick: number; offers: MarketOffer[];
  inventory: Record<string, number[]>; voidNukes: number[];
}
export const createEquipmentMarket = (): EquipmentMarket => ({ rotation: -1, nextTick: 0, offers: [], inventory: {}, voidNukes: [] });
export function ensureEquipment(s: GameState): EquipmentMarket {
  const m = s.goods.market ??= createEquipmentMarket();
  for (const e of s.empires) {
    m.voidNukes[e.id] ??= 0;
    for (const item of MARKET_ITEMS) {
      const stock = m.inventory[item.id] ??= [];
      // Ordinary nations begin with export equipment, not free million-dollar reserves.
      stock[e.id] ??= item.reserve ? 0 : 2;
    }
  }
  return m;
}
/** Only the simulation rolls RNG; opening the market never rerolls the rare offer. */
export function rotateMarket(s: GameState, random: () => number = Math.random) {
  const rotation = Math.floor(s.tick / MARKET_PERIOD);
  if (s.goods.market?.rotation === rotation) return;
  const m = ensureEquipment(s);
  const rare = random() < VOID_CHANCE;
  const living = s.empires.filter(e => e.alive && e.cells > 0);
  if (m.rotation >= 0) for (const e of living) for (const item of MARKET_ITEMS) {
    const stock = m.inventory[item.id]; if (!stock || (stock[e.id] ?? 0) >= 8) continue;
    if (item.reserve) {
      // Minting a reserve locks up its full dollar value; redemption cannot create money.
      if ((s.treasury.coins[e.id] ?? 0) < item.price) continue;
      s.treasury.coins[e.id] -= item.price;
    } else {
      if ((s.goods.stock.arms[e.id] ?? 0) < item.arms || (s.goods.stock.fuel[e.id] ?? 0) < item.fuel || (s.goods.stock.steel[e.id] ?? 0) < item.steel) continue;
      s.goods.stock.arms[e.id] -= item.arms; s.goods.stock.fuel[e.id] -= item.fuel; s.goods.stock.steel[e.id] -= item.steel;
    }
    stock[e.id] = (stock[e.id] ?? 0) + 1;
  }
  m.rotation = rotation; m.nextTick = (rotation + 1) * MARKET_PERIOD;
  m.offers = [];
  const shuffled = [...MARKET_ITEMS];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(random() * (i + 1))), a = shuffled[i], b = shuffled[j];
    if (a && b) { shuffled[i] = b; shuffled[j] = a; }
  }
  // Cursor advances through the full roster: every living country can export every item.
  for (let i = 0; i < Math.min(16, living.length * MARKET_ITEMS.length); i++) {
    const seller = living[(rotation * 16 + i) % living.length];
    const item = shuffled[i % shuffled.length];
    if (!seller || !item) continue;
    const available = m.inventory[item.id]?.[seller.id] ?? 0;
    m.offers.push({ id: `${rotation}-${i}`, seller: seller.id, item: item.id, price: item.price, remaining: Math.min(4, available) });
  }
  if (rare) m.offers.push({ id: `${rotation}-void`, seller: -1, item: "void-nuke", price: VOID_PRICE, remaining: 1 });
}
export function reserveOf(s: GameState, id: number, kind: ReserveKind): number {
  const m = ensureEquipment(s);
  return MARKET_ITEMS.filter(i => i.reserve === kind).reduce((n, i) => n + (m.inventory[i.id]?.[id] ?? 0), 0);
}
export function buyEquipment(s: GameState, buyer: number, offerId: string, payment: "cash" | ReserveKind = "cash"): string {
  const m = ensureEquipment(s), offer = m.offers.find(o => o.id === offerId);
  if (s.phase !== "play" || !s.empires[buyer]?.alive) return "Market unavailable";
  if (!offer || offer.remaining < 1 || s.tick >= m.nextTick) return "Offer expired or sold out";
  const item = MARKET_ITEMS.find(i => i.id === offer.item), special = offer.item === "void-nuke";
  if (special ? offer.seller !== -1 : !s.empires[offer.seller]?.alive || offer.seller === buyer) return "Choose another living seller";
  if (!special && isAtWar(s, buyer, offer.seller)) return "Trade requires peace";
  if (!special && !item) return "Unknown equipment";
  if (!special && (m.inventory[offer.item]?.[offer.seller] ?? 0) < 1) return "Seller is out of stock";
  if (!["cash", "bullion", "bonds"].includes(payment)) return "Invalid payment";
  if (payment !== "cash") {
    if (!special) return "This item costs dollars";
    if (reserveOf(s, buyer, payment) < VOID_RESERVES) return `Need ${VOID_RESERVES} ${payment}`;
    let left = VOID_RESERVES;
    for (const i of MARKET_ITEMS.filter(i => i.reserve === payment)) {
      const stock = m.inventory[i.id]; if (!stock) continue;
      const take = Math.min(left, stock[buyer] ?? 0); stock[buyer] = (stock[buyer] ?? 0) - take; left -= take;
    }
  } else {
    if ((s.treasury.coins[buyer] ?? 0) < offer.price) return `Need $${offer.price.toLocaleString("en-US")}`;
    s.treasury.coins[buyer] -= offer.price;
    if (!special) s.treasury.coins[offer.seller] = (s.treasury.coins[offer.seller] ?? 0) + offer.price;
  }
  offer.remaining--;
  if (special) { m.voidNukes[buyer] = (m.voidNukes[buyer] ?? 0) + 1; return "Bought Void Nuke from ???"; }
  const stock = m.inventory[offer.item];
  if (!stock || !item) return "Unknown equipment";
  stock[offer.seller] = (stock[offer.seller] ?? 0) - 1;
  stock[buyer] = (stock[buyer] ?? 0) + 1;
  return `Bought ${itemName(item, s.empires[offer.seller]?.name ?? "", s.sc.startDate)}`;
}
export function useEquipment(s: GameState, id: number, itemId: string): string {
  const g = ensureGoods(s), m = ensureEquipment(s), item = MARKET_ITEMS.find(i => i.id === itemId), stock = m.inventory[itemId];
  if (s.phase !== "play" || !s.empires[id]?.alive || !item || !stock || (stock[id] ?? 0) < 1) return "No equipment available";
  stock[id] = (stock[id] ?? 0) - 1;
  if (item.reserve) s.treasury.coins[id] = (s.treasury.coins[id] ?? 0) + item.price * 0.95;
  else {
    g.stock.arms[id] = (g.stock.arms[id] ?? 0) + item.arms;
    g.stock.fuel[id] = (g.stock.fuel[id] ?? 0) + item.fuel;
    g.stock.steel[id] = (g.stock.steel[id] ?? 0) + item.steel;
  }
  return `Used ${itemName(item, s.empires[id]?.name ?? "", s.sc.startDate)}`;
}
export function sellEquipment(s: GameState, from: number, to: number, itemId: string, amount: number, price: number): string {
  const m = ensureEquipment(s), item = MARKET_ITEMS.find(i => i.id === itemId), stock = m.inventory[itemId];
  if (s.phase !== "play" || !s.empires[from]?.alive || !s.empires[to]?.alive || from === to) return "Choose another living country";
  if (isAtWar(s, from, to)) return "Trade requires peace";
  if (!item || !stock || !Number.isInteger(amount) || amount < 1 || amount > 1_000_000 || !Number.isFinite(price) || price < 0 || price > 100_000_000) return "Invalid offer";
  if ((stock[from] ?? 0) < amount) return "Not enough equipment";
  if ((s.treasury.coins[to] ?? 0) < amount * price) return "Buyer cannot afford this offer";
  stock[from] = (stock[from] ?? 0) - amount; stock[to] = (stock[to] ?? 0) + amount;
  s.treasury.coins[to] -= amount * price; s.treasury.coins[from] = (s.treasury.coins[from] ?? 0) + amount * price;
  return `Sold ${amount} ${itemName(item, s.empires[from]?.name ?? "", s.sc.startDate)} to ${s.empires[to]?.name}`;
}
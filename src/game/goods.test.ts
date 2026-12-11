import { describe, expect, it } from "vitest";
import { capture, createGame, godWar, tick } from "./state";
import { LAND, type Terrain } from "./terrain";
import type { Scenario } from "./scenarios";
import { armsMultiplier, directTrade, ensureGoods, fuelMultiplier, marketOrder, payConstruction, stepGoods } from "./goods";
import { applyAction } from "../multiplayer/rules";
import { CONFIG } from "./config";
import { MARKET_ITEMS, marketEra } from "./marketCatalog";
import { buyEquipment, ensureEquipment, rotateMarket, reserveOf, sellEquipment, useEquipment } from "./equipmentMarket";
import { launchVoidNuke, stepMissiles } from "./missiles";
import { switchCountry } from "./switchCountry";
import { flowFlipChance, flowPassable } from "./flow";

function game(mode: "flow" | "tokens" = "flow") {
  const w = 12, h = 6, n = w * h;
  const t: Terrain = { w, h, initialOwner: Int16Array.from({ length: n }, (_, c) => c % w < 6 ? 0 : 1), terrain: new Uint8Array(n).fill(LAND), waterDist: new Uint16Array(n), landDist: new Uint16Array(n), river: new Uint8Array(n), ford: new Uint8Array(n), riverWide: new Uint8Array(n), continent: new Int32Array(n), continents: [{ id: 0, size: n }], shore: new Uint8Array(n), landCount: n };
  const sc: Scenario = { id: "goods", name: "Goods", map: { src: "", width: w, height: h }, player: { name: "A", color: "#334455" }, empires: ["A", "B"].map(name => ({ name, color: "#334455", personality: { aggression: 1, expandBias: 0, naval: 0 } })), alliances: [], startTroops: 500, winShare: 1, aiSpawn: { minDistance: 1, minRegion: 1 } };
  const s = createGame(t, sc); s.phase = "play"; s.combatMode = mode; s.spectator = true; s.culturesOn = false;
  for (const e of s.empires) e.nextThink = 1e9;
  return s;
}

describe("strategic goods and dollar market", () => {
  it("produces goods and earns dollars in Tokens combat too", () => {
    const s = game("tokens"), cash = s.treasury.coins[0] ?? 0, arms = s.goods.stock.arms[0] ?? 0;
    for (let i = 0; i < CONFIG.ticksPerSec; i++) tick(s);
    expect(s.treasury.coins[0]).toBeGreaterThan(cash ?? 0);
    expect(s.goods.stock.arms[0]).toBeGreaterThan(arms ?? 0);
  });
  it("a market purchase transfers exact dollars into the chosen stockpile", () => {
    const s = game(); ensureGoods(s); s.treasury.coins[0] = 1000; s.goods.prices.fuel = 4;
    expect(marketOrder(s, 0, "fuel", 10, "buy")).toContain("Bought 10 fuel");
    expect(s.treasury.coins[0]).toBe(958);
    expect(s.goods.stock.fuel[0]).toBe(10 + 20 + 36 * CONFIG.goods.startPerCell.fuel);
  });
  it("a direct sale moves goods and the recipient's payment", () => {
    const s = game(); ensureGoods(s); s.treasury.coins[0] = 0; s.treasury.coins[1] = 500;
    const before = s.goods.stock.steel[0] ?? 0;
    expect(directTrade(s, 0, 1, "steel", 5, 3)).toContain("Sent 5 steel");
    expect(s.goods.stock.steel[0]).toBe(before - 5);
    expect(s.goods.stock.steel[1]).toBe(20 + 36 * CONFIG.goods.startPerCell.steel + 5);
    expect(s.treasury.coins[0]).toBe(15);
    expect(s.treasury.coins[1]).toBe(485);
  });
  it("at-war countries cannot trade with each other", () => {
    const s = game(); godWar(s, 0, 1);
    expect(directTrade(s, 0, 1, "arms", 1, 0)).toBe("Trade requires peace");
  });
  it("construction charges the stated steel and dollar cost", () => {
    const s = game(); ensureGoods(s); s.treasury.coins[0] = 100; s.goods.stock.steel[0] = 50;
    expect(payConstruction(s, 0, 10, 20)).toBe(true);
    expect(s.goods.stock.steel[0]).toBe(40); expect(s.treasury.coins[0]).toBe(80);
    expect(payConstruction(s, 0, 50, 20)).toBe(false);
    expect(s.treasury.coins[0]).toBe(80);
  });
  it("empty arms and fuel stockpiles halve combat power and movement", () => {
    const s = game(); ensureGoods(s);
    s.goods.stock.arms[0] = 0; s.goods.stock.fuel[0] = 0;
    expect(armsMultiplier(s, 0)).toBe(0.5); expect(fuelMultiplier(s, 0)).toBe(0.5);
    s.goods.stock.arms[0] = 1; s.goods.stock.fuel[0] = 1;
    expect(armsMultiplier(s, 0)).toBe(1); expect(fuelMultiplier(s, 0)).toBe(1);
  });
  it("online market orders use the same validated dollar purchase", () => {
    const s = game(); ensureGoods(s); s.spectator = false; s.empires[0].isPlayer = true;
    s.treasury.coins[0] = 1000; s.goods.prices.arms = 4;
    expect(applyAction(s, 0, { type: "market", good: "arms", amount: 5, side: "buy" })).toContain("Bought 5 arms");
    expect(s.treasury.coins[0]).toBe(979);
  });
  it("war consumes arms and fuel without consuming steel", () => {
    const s = game(); godWar(s, 0, 1); s.tick = CONFIG.ticksPerSec;
    stepGoods(s);
    expect(s.goods.consumed.arms[0]).toBeGreaterThan(0);
    expect(s.goods.consumed.fuel[0]).toBeGreaterThan(0);
    expect(s.goods.consumed.steel[0]).toBe(0);
  });
});


describe("rotating equipment market", () => {
  it("has 50 usable items rather than hundreds of cosmetic goods", () => {
    expect(MARKET_ITEMS).toHaveLength(50);
    expect(new Set(MARKET_ITEMS.map(i => i.id)).size).toBe(50);
    for (const i of MARKET_ITEMS) expect(i.arms + i.fuel + i.steel > 0 || Boolean(i.reserve)).toBe(true);
  });
  it.each(MARKET_ITEMS)("$id feeds its specified game resource or reserve", item => {
    const s = game(); ensureGoods(s); const m = ensureEquipment(s); m.inventory[item.id] = [1, 0];
    const arms = s.goods.stock.arms[0] ?? 0, fuel = s.goods.stock.fuel[0] ?? 0, steel = s.goods.stock.steel[0] ?? 0, cash = s.treasury.coins[0] ?? 0;
    expect(useEquipment(s, 0, item.id)).toContain("Used");
    expect(m.inventory[item.id]?.[0]).toBe(0);
    expect(s.goods.stock.arms[0]).toBe(arms + item.arms);
    expect(s.goods.stock.fuel[0]).toBe(fuel + item.fuel);
    expect(s.goods.stock.steel[0]).toBe(steel + item.steel);
    expect(s.treasury.coins[0]).toBe(cash + (item.reserve ? 1_900_000 : 0));
  });
  it("ancient sellers use ancient equipment, not missiles", () => {
    expect(marketEra("0117-01-01")).toBe(0);
    expect(marketEra("1259-01-01")).toBe(1);
    expect(marketEra("1805-01-01")).toBe(2);
    expect(marketEra("1939-01-01")).toBe(3);
    expect(marketEra("2026-01-01")).toBe(4);
    expect(MARKET_ITEMS.filter(i => /missile|rocket|rifle|SAM/i.test(i.names[marketEra("0117-01-01")]))).toHaveLength(0);
  });
  it("offers rotate every 60 days and never reroll on repeated access", () => {
    const s = game(); rotateMarket(s, () => 0.5);
    const before = s.goods.market.offers;
    expect(before.length).toBe(16);
    s.tick = 59; rotateMarket(s, () => 0);
    expect(s.goods.market.offers).toBe(before);
    s.tick = 60; rotateMarket(s, () => 0.5);
    expect(s.goods.market.rotation).toBe(1);
    expect(s.goods.market.offers).not.toBe(before);
  });
  it("the Void Nuke appears only below the exact 0.1% threshold and only from ???", () => {
    const s = game(); rotateMarket(s, () => 0.001);
    expect(s.goods.market.offers.some(o => o.item === "void-nuke")).toBe(false);
    s.tick = 60; rotateMarket(s, () => 0.000999);
    expect(s.goods.market.offers.find(o => o.item === "void-nuke")?.seller).toBe(-1);
  });
  it("Void Nuke costs exactly 100m dollars, is one use, and sells out", () => {
    const s = game(); rotateMarket(s, () => 0);
    const offer = s.goods.market.offers.find(o => o.item === "void-nuke"); if (!offer) throw new Error("Missing rare offer");
    s.treasury.coins[0] = 99_999_999;
    expect(buyEquipment(s, 0, offer.id)).toBe("Need $100,000,000");
    s.treasury.coins[0] = 100_000_000;
    expect(buyEquipment(s, 0, offer.id)).toContain("Bought Void Nuke");
    expect(s.treasury.coins[0]).toBe(0); expect(s.goods.market.voidNukes[0]).toBe(1);
    expect(buyEquipment(s, 0, offer.id)).toBe("Offer expired or sold out");
  });
  it.each(["bullion", "bonds"] as const)("Void payment consumes exactly 50 %s, not a mixture", kind => {
    const s = game(); rotateMarket(s, () => 0);
    const item = MARKET_ITEMS.find(i => i.reserve === kind), offer = s.goods.market.offers.find(o => o.item === "void-nuke");
    if (!item || !offer) throw new Error("Missing fixture");
    s.goods.market.inventory[item.id] = [49, 0];
    expect(buyEquipment(s, 0, offer.id, kind)).toBe(`Need 50 ${kind}`);
    s.goods.market.inventory[item.id] = [50, 0]; const cash = s.treasury.coins[0];
    expect(buyEquipment(s, 0, offer.id, kind)).toContain("Bought Void Nuke");
    expect(reserveOf(s, 0, kind)).toBe(0); expect(s.treasury.coins[0]).toBe(cash);
  });
  it("war blocks country offers, spot purchases and equipment sales without charging", () => {
    const s = game(); rotateMarket(s, () => 0.5);
    const o = s.goods.market.offers.find(o => o.seller === 1 && o.remaining > 0); if (!o) throw new Error("Missing seller");
    s.treasury.coins[0] = 1000; godWar(s, 0, 1);
    expect(buyEquipment(s, 0, o.id)).toBe("Trade requires peace");
    expect(marketOrder(s, 0, "arms", 1, "buy")).toBe("No peaceful country can fill this order");
    expect(sellEquipment(s, 0, 1, "equipment-0", 1, 0)).toBe("Trade requires peace");
    expect(s.treasury.coins[0]).toBe(1000);
  });
  it("all countries can buy and sell ordinary equipment and money reaches the seller", () => {
    const s = game(); rotateMarket(s, () => 0.5);
    const o = s.goods.market.offers.find(o => o.seller === 1 && o.remaining > 0); if (!o) throw new Error("Missing offer");
    s.treasury.coins[0] = 1000; const cash = s.treasury.coins[1] ?? 0, stock = s.goods.market.inventory[o.item]?.[1] ?? 0;
    expect(buyEquipment(s, 0, o.id)).toContain("Bought");
    expect(s.treasury.coins[1]).toBe(cash + o.price);
    expect(s.goods.market.inventory[o.item]?.[1]).toBe(stock - 1);
    expect(sellEquipment(s, 0, 1, o.item, 1, 50)).toContain("Sold 1");
  });
  it("online orders enforce wartime restrictions and expired offers", () => {
    const s = game(); s.empires[0].isPlayer = true; rotateMarket(s, () => 0.5);
    const o = s.goods.market.offers.find(o => o.seller === 1 && o.remaining > 0); if (!o) throw new Error("Missing offer");
    godWar(s, 0, 1);
    expect(applyAction(s, 0, { type: "equipmentBuy", offer: o.id })).toBe("Trade requires peace");
    s.tick = 60;
    expect(applyAction(s, 0, { type: "equipmentBuy", offer: o.id })).toBe("Offer expired or sold out");
  });
  it("Void bypasses disabled conventional missiles, consumes one charge, and cannot be reclaimed", () => {
    const s = game(); ensureEquipment(s).voidNukes[0] = 1; s.noMissiles = true;
    const target = s.capital[1];
    const r = launchVoidNuke(s, 0, target); if (typeof r === "string") throw new Error(r);
    expect(r.kind).toBe("void"); expect(s.goods.market.voidNukes[0]).toBe(0);
    s.tick = r.impactTick; stepMissiles(s);
    expect(s.missiles?.voidCells?.has(target)).toBe(true);
    expect(s.owner[target]).toBe(-1);
    capture(s, target, 0); expect(s.owner[target]).toBe(-1);
    s.tick += 100000; stepMissiles(s);
    expect(s.missiles?.craters.some(c => c.kind === "void")).toBe(true);
  });
  it("Flow combat also uses arms and campaign supplies", () => {
    const s = game(); ensureGoods(s); godWar(s, 0, 1);
    s.treasury.attack.set(1, 100); s.flow.aggression = 0.3; s.flow.target = 1; s.goods.stock.arms = [100, 100]; s.goods.stock.fuel = [100, 100];
    const healthy = flowFlipChance(s, 0, 1, 5, 6);
    expect(healthy).toBeGreaterThan(0);
    s.goods.stock.arms[0] = 0; s.goods.stock.fuel[0] = 0;
    expect(flowFlipChance(s, 0, 1, 5, 6)).toBeCloseTo(healthy * 0.25);
    expect(flowPassable(s, 6)).toBe(true);
    if (s.missiles) s.missiles.voidCells = new Set([6]);
    else s.missiles = { inFlight: [], craters: [], nextId: 1, lastLaunch: new Map(), voidCells: new Set([6]) };
    expect(flowPassable(s, 6)).toBe(false);
  });
  it("switching country preserves inventories, charges and seller identity", () => {
    const s = game(); s.spectator = false; rotateMarket(s, () => 0.5);
    s.goods.market.inventory['equipment-0'] = [3, 7]; s.goods.market.voidNukes = [0, 1];
    const offer = s.goods.market.offers.find(o => o.seller === 1); if (!offer) throw new Error("Missing offer");
    expect(switchCountry(s, 1)).toBeNull();
    expect(s.goods.market.inventory['equipment-0']?.[0]).toBe(7);
    expect(s.goods.market.voidNukes[0]).toBe(1); expect(offer.seller).toBe(0);
  });
});

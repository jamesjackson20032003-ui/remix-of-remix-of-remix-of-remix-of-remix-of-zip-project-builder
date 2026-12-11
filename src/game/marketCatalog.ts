// Fifty functional equipment lots. Names change with both seller and scenario era.
export type MarketEra = 0 | 1 | 2 | 3 | 4;
export type ReserveKind = "bullion" | "bonds";
export interface MarketItem {
  id: string; names: readonly [string, string, string, string, string];
  category: string; price: number; arms: number; fuel: number; steel: number;
  reserve?: ReserveKind;
}
type Names = MarketItem["names"];
const groups: { category: string; price: number; arms: number; fuel: number; steel: number; reserve?: ReserveKind; names: Names[] }[] = [
  { category: "Infantry", price: 100, arms: 25, fuel: 0, steel: 0, names: [
    ["Short swords", "Arming swords", "Flintlock muskets", "Bolt-action rifles", "Assault rifles"],
    ["Javelins", "Crossbows", "Carbines", "Submachine guns", "Squad carbines"],
    ["Sling stones", "War arrows", "Musket cartridges", "Rifle cartridges", "Caseless ammunition"],
    ["Spearheads", "Pikes", "Bayonets", "Machine guns", "Squad automatic weapons"],
    ["Bowstrings", "Longbows", "Powder horns", "Grenades", "Precision rifle kits"],
  ] },
  { category: "Protection", price: 80, arms: 20, fuel: 0, steel: 0, names: [
    ["Bronze helmets", "Great helms", "Cavalry helmets", "Steel helmets", "Ballistic helmets"],
    ["Wooden shields", "Kite shields", "Cuirasses", "Flak jackets", "Body armour"],
    ["Scale armour", "Chainmail", "Breastplates", "Armoured shields", "Ceramic armour plates"],
    ["Leather greaves", "Plate greaves", "Gorget sets", "Protective goggles", "Combat eye protection"],
    ["Shield bindings", "Shield bosses", "Armour repair kits", "Gas masks", "CBRN protection kits"],
  ] },
  { category: "Artillery", price: 200, arms: 50, fuel: 0, steel: 0, names: [
    ["Ballista bolts", "Trebuchet stones", "Round shot", "Howitzer shells", "Guided artillery shells"],
    ["Onager slings", "Mangonel slings", "Field cannon", "Field howitzers", "Rocket artillery packs"],
    ["Scorpion bolts", "Springald bolts", "Grapeshot", "Shrapnel shells", "Airburst ammunition"],
    ["Torsion bundles", "Siege winches", "Cannon powder", "Artillery propellant", "Modular propellant charges"],
    ["Stone throwers", "Counterweight kits", "Siege mortars", "Heavy mortars", "Precision mortar rounds"],
  ] },
  { category: "Siege", price: 160, arms: 20, fuel: 0, steel: 16, names: [
    ["Battering rams", "Armoured rams", "Petards", "Demolition charges", "Breaching charges"],
    ["Siege ladders", "Assault ladders", "Scaling kits", "Assault bridges", "Combat breaching kits"],
    ["Siege towers", "Covered siege towers", "Sap rollers", "Assault engineering kits", "Bunker assault kits"],
    ["Mining picks", "Sapper picks", "Siege shovels", "Entrenching kits", "Combat excavation kits"],
    ["Incendiary pitch", "Fire pots", "Incendiary shot", "Incendiary shells", "Thermobaric breaching rounds"],
  ] },
  { category: "Fortifications", price: 100, arms: 0, fuel: 0, steel: 20, names: [
    ["Wall stone blocks", "Castle stone blocks", "Bastion masonry", "Bunker concrete", "Hardened bunker panels"],
    ["Palisade timbers", "Castle hoardings", "Gabion kits", "Trench revetments", "Blast-wall kits"],
    ["Lime mortar", "Castle mortar", "Fort mortar", "Reinforced slabs", "Rapid-set fortification kits"],
    ["Watchtower kits", "Gatehouse kits", "Redoubt kits", "Pillbox kits", "Observation bunker kits"],
    ["Earthwork baskets", "Ditch tools", "Earth-rampart kits", "Barbed-wire kits", "Perimeter barrier kits"],
  ] },
  { category: "Cities", price: 250, arms: 0, fuel: 0, steel: 50, names: [
    ["Aqueduct sections", "Well-building kits", "Waterworks kits", "Water-pump stations", "Water-treatment modules"],
    ["Granary kits", "Storehouse kits", "Warehouse kits", "Freight-depot kits", "Logistics-hub modules"],
    ["Road paving blocks", "Bridge masonry", "Paved-road kits", "Roadbed kits", "Urban infrastructure kits"],
    ["Market-hall timbers", "Guildhall kits", "Town-hall kits", "Civic-building kits", "Municipal service modules"],
    ["Bathhouse masonry", "Hospital timbers", "Infirmary kits", "Field-hospital structures", "Emergency hospital modules"],
  ] },
  { category: "Transport", price: 150, arms: 0, fuel: 50, steel: 0, names: [
    ["Galley supply kits", "Cog supply kits", "Transport-ship kits", "Landing-craft kits", "Amphibious transport kits"],
    ["Pontoon barges", "Pontoon boats", "Pontoon trains", "Pontoon bridge trucks", "Modular ferry kits"],
    ["Pack-mule teams", "Packhorse teams", "Transport wagons", "Supply trucks", "Tactical transport kits"],
    ["Chariot harnesses", "Cart harnesses", "Cavalry remount kits", "Motor-pool spares", "Vehicle maintenance kits"],
    ["Oar bundles", "Sail-and-rigging kits", "Ship rigging", "Marine engine spares", "Fleet servicing kits"],
  ] },
  { category: "Campaign supplies", price: 140, arms: 20, fuel: 20, steel: 0, names: [
    ["Legion ration packs", "Campaign ration sacks", "Hardtack crates", "Field ration tins", "Combat ration packs"],
    ["Marching sandals", "Marching boots", "Campaign boots", "Army boot crates", "Combat boot kits"],
    ["Linen field dressings", "Herbal dressing kits", "Bandage rolls", "Trauma dressing crates", "Combat trauma kits"],
    ["Leather water skins", "Water-barrel carts", "Canteen crates", "Water purification kits", "Portable purification kits"],
    ["Campaign tents", "Pavilion kits", "Army tent rolls", "Field shelter kits", "Expedition shelter modules"],
  ] },
  { category: "Reserves", price: 2_000_000, arms: 0, fuel: 0, steel: 0, reserve: "bullion", names: [
    ["Gold ingots", "Gold bullion", "Swiss bullion", "Swiss bullion", "Swiss bullion"],
    ["Silver reserve bars", "Silver reserve bars", "Silver reserve bars", "Silver reserve bars", "Silver reserve bars"],
    ["Gold coin chests", "Gold coin chests", "Gold coin chests", "Gold reserve coins", "Gold reserve coins"],
    ["Minted electrum", "Minted gold reserves", "Minted gold reserves", "Certified bullion", "Certified bullion"],
    ["Royal treasure bars", "Royal treasure bars", "Treasury bullion", "Treasury bullion", "Treasury bullion"],
  ] },
  { category: "Reserves", price: 2_000_000, arms: 0, fuel: 0, steel: 0, reserve: "bonds", names: [
    ["Treasury debt tablets", "Royal debt tallies", "War bonds", "War bonds", "War bonds"],
    ["Tribute certificates", "Tribute certificates", "Treasury notes", "Treasury notes", "Treasury notes"],
    ["Merchant debt tablets", "Merchant credit notes", "Sovereign bonds", "Sovereign bonds", "Sovereign bonds"],
    ["Campaign debt tablets", "Campaign debt tallies", "Campaign bonds", "Defence bonds", "Defence bonds"],
    ["State credit tablets", "Royal credit notes", "National savings bonds", "National savings bonds", "National savings bonds"],
  ] },
];
export const MARKET_ITEMS: MarketItem[] = groups.flatMap((g, group) => g.names.map((names, i) => ({
  id: `equipment-${group * 5 + i}`, names, category: g.category, price: g.price,
  arms: g.arms, fuel: g.fuel, steel: g.steel, ...(g.reserve ? { reserve: g.reserve } : {}),
})));
export function marketEra(date?: string): MarketEra {
  const year = Number(date?.match(/^-?\d+/)?.[0] ?? 2026);
  return year < 500 ? 0 : year < 1500 ? 1 : year < 1850 ? 2 : year < 1950 ? 3 : 4;
}
export const itemName = (item: MarketItem, country: string, date?: string) => `${country} · ${item.names[marketEra(date)]}`;
export function itemUse(item: MarketItem): string {
  if (item.reserve) return `Redeem for $1,900,000 or hold toward the 50-${item.reserve} Void Nuke payment`;
  const uses = [item.arms ? `${item.arms} arms for division combat` : "", item.fuel ? `${item.fuel} campaign supplies for movement and fleets` : "", item.steel ? `${item.steel} construction supplies for forts, cities and sites` : ""].filter(Boolean);
  return uses.join("; ");
}
import { customScenario, SEA_CELL, NEUTRAL, type CustomMapData } from "./customMap";

/** Ordinary custom-map data: training never changes the combat engine. */
export function trainingMap(): CustomMapData {
  const w = 240, h = 180;
  const cells = new Int16Array(w * h).fill(SEA_CELL);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const coast = 5 * Math.sin(y / 12) + 3 * Math.cos(x / 17);
    if (x > 15 + coast && x < 221 + coast && y > 16 + coast && y < 110 + coast) cells[y * w + x] = x < 113 ? 0 : 1;
    if (((x - 164) / 53) ** 2 + ((y - 147) / 24) ** 2 < 1) cells[y * w + x] = 2;
    if (((x - 49) / 25) ** 2 + ((y - 143) / 19) ** 2 < 1) cells[y * w + x] = NEUTRAL;
  }
  return {
    version: 1, id: "training", name: "Tutorial: The Proving Grounds", updated: 1,
    w, h, cells, startDate: "2026-01-01", winShare: 0.7,
    countries: [
      { name: "Training Realm", color: "#2e86ab", aggression: 0.05, capital: 55 * w + 55, capitalName: "Academy", leaders: { ruler: { name: "Alex Rowan", title: "Regent", traits: ["recruiter"] }, marshals: [{ name: "Mira Vale", stars: 2, traits: ["ironwall"] }] } },
      { name: "Border Realm", color: "#d1495b", aggression: 0.05, capital: 55 * w + 178, capitalName: "Border Keep" },
      { name: "Island Realm", color: "#f2a541", aggression: 0.05, capital: 147 * w + 164, capitalName: "Harbour", leaders: { marshals: [{ name: "Max Stirner", stars: 2, traits: ["mightIsProperty", "statelessRaider"], stirner: true }] } },
    ],
  };
}

export const TUTORIAL = { ...customScenario(trainingMap()), id: "tutorial", startTroops: 1200, rebellionRate: 0.1 };
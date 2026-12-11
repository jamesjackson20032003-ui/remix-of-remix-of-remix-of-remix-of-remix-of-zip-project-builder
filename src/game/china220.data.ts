import { wobble } from "./borderNoise";
import type { HistoricCountry } from "./pacific1941.data";

export const CHINA_220_BOUNDS = { west: 84, east: 128, south: 17, north: 46 };

export const COUNTRIES_CHINA_220: HistoricCountry[] = [
  { name: "Wei", faction: "Wei", color: "#f2a2a8", sources: ["China"] },
  { name: "Shu Han", faction: "Shu", color: "#5ad4d0", sources: ["China"] },
  { name: "Eastern Wu", faction: "Wu", color: "#82d95e", sources: ["China", "Vietnam", "Taiwan"] },
  { name: "Goguryeo", faction: "Goguryeo", color: "#e07a8a", sources: ["North Korea"] },
  { name: "Xianbei", faction: "Xianbei", color: "#b09a62", sources: [] },
  { name: "Qiang", faction: "Qiang", color: "#9a8fb0", sources: [] },
  { name: "Silla", faction: "Silla", color: "#5fc9d9", sources: ["South Korea"] },
  { name: "Baekje", faction: "Baekje", color: "#d9a83c", sources: ["South Korea"] },
  { name: "Wusun", faction: "Wusun", color: "#c4b07a", sources: ["Kazakhstan", "Kyrgyzstan"] },
  { name: "Kushan Empire", faction: "Kushan Empire", color: "#c98a5c", sources: ["India", "Bangladesh"] },
  { name: "Himalayan Tribes", faction: "Himalayan Tribes", color: "#c9c2a8", sources: ["Bhutan", "Nepal"] },
  { name: "Pyu", faction: "Pyu", color: "#a7c36b", sources: ["Myanmar"] },
  { name: "Tai Peoples", faction: "Tai", color: "#7fb8a0", sources: ["Laos", "Thailand"] },
  { name: "Buyeo", faction: "Buyeo", color: "#b07fc0", sources: [] },
  { name: "Wa", faction: "Wa", color: "#e6c36a", sources: ["Japan"] },
];

export function countryOwnerChina220(source: string, rawLon: number, rawLat: number): number {
  const [lon, lat] = wobble(rawLon, rawLat, 0.75);
  if (source === "North Korea") return lat >= 40 ? 3 : lon < 126.5 ? 7 : 6; // Goguryeo north, Baekje and Silla south
  if (source === "South Korea") return lon < 127 ? 7 : 6; // Baekje southwest, Silla southeast
  if (source === "Vietnam" || source === "Taiwan") return 2; // Jiaozhou and Yizhou under Wu
  if (source === "Mongolia") return 4; // Xianbei confederation
  if (source === "Russia") return lon > 122 ? 12 : 4; // Buyeo in the far northeast
  const neighbour = COUNTRIES_CHINA_220.findIndex((c, i) => i >= 8 && c.sources.includes(source));
  if (neighbour >= 0) return neighbour;
  if (source !== "China") return 4;
  if (lon >= 123.5 && lat >= 40) return 3; // Goguryeo held Liaodong and the northeast
  if (lon < 96 && lat >= 36.5 && lat <= 43) return 0; // the Western Regions under Wei
  if (lat >= 41.5 && lon < 123.5) return 4; // Xianbei steppe north of the frontier
  if (lon < 98.5 && lat < 36.5) return 5; // Qiang highlands of the southwest
  // Broad historical spheres: Wei in the north, Shu in the Sichuan basin,
  // and Wu across the Yangtze valley and southeast.
  const weiLine = 32.4 + Math.max(0, lon - 110) * 0.2;
  if (lat >= weiLine) return 0;
  const shuEast = 111.2 - Math.max(0, lat - 27) * 0.12;
  if (lon < shuEast && lat >= 25.2) return 1;
  return 2;
}

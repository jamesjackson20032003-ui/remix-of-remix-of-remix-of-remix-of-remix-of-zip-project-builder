import { wobble } from "./borderNoise";
import type { HistoricCountry } from "./pacific1941.data";

export const CIVIL_WAR_BOUNDS = { west: -170, east: -60, south: 15.5, north: 56 };

export const COUNTRIES_CIVIL_WAR: HistoricCountry[] = [
  { name: "Union", faction: "Union", color: "#4a5fa8", sources: ["United States of America"] },
  { name: "Confederacy", faction: "Confederacy", color: "#b0523f", sources: ["United States of America"] },
  { name: "Dakota Territory", faction: "Neutral", color: "#a8a396", sources: ["United States of America"] },
  { name: "Nebraska Territory", faction: "Neutral", color: "#b4afa2", sources: ["United States of America"] },
  { name: "Washington Territory", faction: "Neutral", color: "#9e9a8d", sources: ["United States of America"] },
  { name: "Idaho Territory", faction: "Neutral", color: "#a49f92", sources: ["United States of America"] },
  { name: "Utah Territory", faction: "Neutral", color: "#b3aea1", sources: ["United States of America"] },
  { name: "New Mexico Territory", faction: "Neutral", color: "#aaa598", sources: ["United States of America"] },
  { name: "Nevada Territory", faction: "Neutral", color: "#aca79a", sources: ["United States of America"] },
  { name: "Colorado Territory", faction: "Neutral", color: "#a19c8f", sources: ["United States of America"] },
  { name: "Indian Territory", faction: "Indian Territory", color: "#d8c9a3", sources: ["United States of America"] },
  { name: "Canada", faction: "British", color: "#b84040", sources: ["Canada"] },
  { name: "Mexico", faction: "Mexico", color: "#4f9e58", sources: ["Mexico"] },
  { name: "Russian America", faction: "Russia", color: "#8a8f96", sources: ["United States of America"] },
  { name: "Hawaii", faction: "Hawaii", color: "#d9a83c", sources: ["United States of America"] },
  { name: "Spanish Caribbean", faction: "Spain", color: "#d9b13c", sources: ["Cuba", "Puerto Rico", "Dominican Rep.", "United States Virgin Is."] },
  { name: "Haiti", faction: "Haiti", color: "#6f5fc9", sources: ["Haiti"] },
  {
    name: "British West Indies",
    faction: "British",
    color: "#b06a6a",
    sources: ["Jamaica", "Bahamas", "Trinidad and Tobago", "Barbados", "Grenada", "St. Lucia", "Dominica", "St. Kitts and Nevis", "Antigua and Barb.", "St. Vin. and Gren.", "Cayman Is.", "Turks and Caicos Is.", "Anguilla", "British Virgin Is.", "Montserrat", "Bermuda"],
  },
];

const BRITISH_WEST_INDIES = new Set(COUNTRIES_CIVIL_WAR[17].sources);

export function countryOwnerCivilWar(source: string, rawLon: number, rawLat: number): number {
  const [lon, lat] = wobble(rawLon, rawLat, 0.5);
  if (source === "Canada") return 11; // the Province of Canada and the British colonies
  if (source === "Mexico") return 12; // Mexico under Benito Juarez
  if (source === "Cuba" || source === "Puerto Rico" || source === "Dominican Rep." || source === "United States Virgin Is.") return 15;
  if (source === "Haiti") return 16; // independent since 1804
  if (BRITISH_WEST_INDIES.has(source)) return 17;
  if (source !== "United States of America") return -2;
  if (lon < -150 && lat < 25) return 14; // the Kingdom of Hawaii
  if (lon < -130.5) return 13; // Russian America
  // Washington Territory: the Pacific Northwest above the Columbia.
  if (lat >= 45.7 && lat < 49 && lon < -116.9) return 4;
  // Oregon had been admitted as a free state in 1859.
  if (lat >= 42 && lat < 45.7 && lon < -116.6) return 0;
  // Idaho Territory: the unorganized mountain region between Washington, Dakota and Utah.
  if (lat >= 42 && lat < 49 && lon < -104.05 && lon >= -116.9) return 5;
  // Dakota Territory covered both present-day Dakotas.
  if (lat >= 43 && lat < 49 && lon < -96.4 && lon >= -104.05) return 2;
  // Nebraska Territory.
  if (lat >= 40 && lat < 43 && lon < -95.4 && lon >= -104.05) return 3;
  // Nevada Territory, organized March 1861.
  if (lat >= 37 && lat < 42 && lon < -114.05 && lon >= -120.1) return 8;
  // Utah Territory.
  if (lat >= 37 && lat < 42 && lon < -109.05 && lon >= -114.05) return 6;
  // Colorado Territory, organized February 1861.
  if (lat >= 37 && lat < 42 && lon < -102.05 && lon >= -109.05) return 9;
  // New Mexico Territory; only its southern strip was claimed as the
  // Confederate Territory of Arizona.
  if (lon >= -114.8 && lon < -108.9 && lat >= 31.4 && lat < 34.4) return 1;
  if (lon >= -114.8 && lon < -103.05 && lat >= 31.4 && lat < 37) return 7;
  // Indian Territory: unaligned in 1861.
  if (lon > -103.2 && lon < -94.6 && lat > 33.6 && lat < 37) return 10;
  // Texas, including the panhandle.
  if (lon >= -106.7 && lat < 36.55) return 1;
  // The Pacific coast states stayed in the Union.
  if (lat >= 32.5 && lat < 46.3 && (lon < -120.6 || (lat < 39 && lon < -117.8) || (lat >= 41.9 && lon < -117.2))) return 0;
  // The secession line runs from the Rio Grande through Kentucky to the Atlantic.
  let divide = 36.5;
  if (lon < -94) divide = 36.3;
  else if (lon < -89) divide = 36.7;
  else if (lon < -83) divide = 37.1;
  else if (lon < -78) divide = 38.1;
  else divide = 38.85;
  return lat < divide ? 1 : 0;
}

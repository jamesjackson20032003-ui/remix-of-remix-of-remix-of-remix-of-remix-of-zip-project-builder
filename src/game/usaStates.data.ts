import atlas from "us-atlas/states-10m.json";
import type { HistoricCountry } from "./pacific1941.data";

// Contrast is deliberately varied between neighboring states, while all fills stay blue.
const BLUES = ["#78b9de", "#356ea6", "#a6cfe5", "#4d8ec4", "#6c9fb7", "#3c82b4", "#95b9d8", "#5779ae", "#62a9d3", "#87a9c7"];
export const COUNTRIES_USA_STATES: HistoricCountry[] = atlas.objects.states.geometries
  .filter((state) => Number(state.id) < 60 && state.id !== "11")
  .sort((a, b) => a.properties.name.localeCompare(b.properties.name))
  .map((state, i) => ({ name: state.properties.name, faction: state.properties.name, sources: [state.properties.name], color: BLUES[(i * 7 + Math.floor(i / 10)) % BLUES.length] }));
export function stateOwner(source: string): number {
  // DC is too small to survive rasterization; include it in Maryland rather than invent a 51st state.
  return COUNTRIES_USA_STATES.findIndex((state) => state.name === (source === "District of Columbia" ? "Maryland" : source));
}

const c = (name: string, color: string, sources = [name]): HistoricCountry => ({ name, faction: name, color, sources });
export const USA_NEIGHBORS: HistoricCountry[] = [
  c("Canada", "#bd6669"), c("Mexico", "#71a16e"), c("Cuba", "#c4b163"), c("Bahamas", "#ac85bc"),
  c("Jamaica", "#a1b575"), c("Haiti", "#bd8caa"), c("Dominican Republic", "#d09c74", ["Dominican Rep."]),
  c("Puerto Rico", "#a394be"), c("Guatemala", "#b8a278"), c("Belize", "#80af9c"), c("Honduras", "#ba9193"),
  c("El Salvador", "#afa56d"), c("Nicaragua", "#87b8a2"), c("Costa Rica", "#b184a3"), c("Panama", "#cab477"),
  c("Colombia", "#a1b376"), c("Venezuela", "#c79582"), c("Trinidad and Tobago", "#b88eab"),
  c("Dominica", "#9fbd7c"), c("Saint Lucia", "#c5af80", ["Saint Lucia", "St. Lucia"]),
  c("Grenada", "#c39280"), c("Barbados", "#bea867"), c("Antigua and Barbuda", "#b489af"),
  c("Saint Kitts and Nevis", "#94b779", ["St. Kitts and Nevis"]),
  c("Saint Vincent and the Grenadines", "#c8a79a", ["St. Vin. and Gren."]),
  c("UK Territories", "#b5a283", ["Cayman Is.", "Turks and Caicos Is.", "Bermuda", "British Virgin Is.", "Anguilla", "Montserrat"]),
  c("French Caribbean", "#9ba38a", ["France", "St-Martin", "St-Barthélemy"]),
  c("Dutch Caribbean", "#bc9c77", ["Curaçao", "Aruba", "Sint Maarten", "Caribbean Netherlands"]),
  c("US Virgin Islands", "#8cabb2", ["U.S. Virgin Is."]), c("Russia", "#a38aad"),
];
export const USA_EMPIRES = [...COUNTRIES_USA_STATES, ...USA_NEIGHBORS];
export function usaNeighborOwner(source: string): number {
  const id = USA_NEIGHBORS.findIndex((country) => country.sources.includes(source));
  return id < 0 ? -1 : COUNTRIES_USA_STATES.length + id;
}
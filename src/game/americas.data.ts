import type { HistoricCountry } from "./pacific1941.data";

export const AMERICAS_BOUNDS = { west: -170, east: -30, south: -57, north: 72 };

const k = (name: string, color: string, sources: string[] = [name]): HistoricCountry => ({
  name,
  faction: name,
  color,
  sources,
});

// Present-day nations of both American continents, each its own color.
export const COUNTRIES_AMERICAS: HistoricCountry[] = [
  k("Canada", "#c9564c"),
  k("Greenland", "#b9c6cc"),
  k("USA", "#4a5fa8", ["United States of America"]),
  k("Mexico", "#4f9e58"),
  k("Cuba", "#d9a83c"),
  k("Bahamas", "#7fc9bf"),
  k("Jamaica", "#c9a05f"),
  k("Haiti", "#8f5fc9"),
  k("Dominican Republic", "#5f8fd9", ["Dominican Rep."]),
  k("Puerto Rico", "#d97f5f"),
  k("Guatemala", "#c9c25f"),
  k("Belize", "#5fb0a0"),
  k("Honduras", "#5f9ec9"),
  k("El Salvador", "#c96f8f"),
  k("Nicaragua", "#8fc95f"),
  k("Costa Rica", "#c98f5f"),
  k("Panama", "#5fc9d9"),
  k("Colombia", "#d9c25f"),
  k("Venezuela", "#a05f8f"),
  k("Guyana", "#5fc98f"),
  k("Suriname", "#c98f8f"),
  k("Ecuador", "#5f7fc9"),
  k("Peru", "#c95f7f"),
  k("Brazil", "#5fae5f"),
  k("Bolivia", "#b0b05f"),
  k("Paraguay", "#c97f5f"),
  k("Chile", "#9c6b8f"),
  k("Argentina", "#7fb0d9"),
  k("Uruguay", "#5fc9a8"),
];

// French Guiana (part of the France polygon) and small territories stay background.
export function countryOwnerAmericas(source: string, _rawLon: number, _rawLat: number): number {
  return COUNTRIES_AMERICAS.findIndex((c) => c.sources.includes(source));
}

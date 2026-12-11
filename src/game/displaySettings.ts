// Map display layers the player can switch on and off individually (menu → Display).
// Pure data + persistence helpers: renderers read these flags, the sim never does.

export interface DisplaySettings {
  populationDensity: boolean; // cached population heatmap overlay
  biomeMap: boolean; // cached biome regions overlay
  politicalUnderlay: boolean; // country colours beneath population and biome overlays
  countryNames: boolean; // country names and flags on territory
  countryNamesOnly: boolean; // show the written name without its flag badge
  capitals: boolean; // capital stars, capital names and capital defender tokens
  zoomLabels: boolean; // Google Maps-style: hide when zoomed out, flag at medium zoom, name when close
  countryFlagsOnly: boolean; // show just each country's flag instead of its written name
  cityMarkers: boolean;  // capital stars, city squares, founded towns, Flow banks
  cityNames: boolean;    // city name labels (when zoomed in)
  citySupplyText: boolean; // "N reserve" written under every city and capital
  guards: boolean;       // peacetime border guard shields
  fronts: boolean;       // front lines, army numbers, unit counters, fleets, forts
  unitFlags: boolean;    // flags on unit counters (off = plain country colour, much cheaper)
  leaders: boolean;      // ruler and field-marshal units with their legions
  silos: boolean;        // fixed missile launch silos
  missiles: boolean;     // missiles and interceptors in flight, target rings, blasts and craters
  sams: boolean;         // SAM launcher batteries
  airDefense: boolean;   // SAM radar rings and missile lock brackets
  borders: boolean;      // darker frontier outlines between countries
  terrainTint: boolean;  // biome ground showing through country colour (off = flat colour)
  relief: boolean;       // mountain hillshading
  shores: boolean;       // sandy coastline band
  unrest: boolean;       // red glow over restless regions
  allianceOneColour: boolean; // with unifiedAlliances: paint the whole faction in the leader's colour
  unifiedAlliances: boolean; // show each faction as one state: leader's colour, flag and faction name
}

export type DisplayKey = keyof DisplaySettings;

/** Everything on: the normal game look. */
export const FULL_DISPLAY: Readonly<DisplaySettings> = Object.freeze({
  populationDensity: false, biomeMap: false, politicalUnderlay: true, countryNames: true, countryNamesOnly: false, capitals: true, zoomLabels: true, countryFlagsOnly: false, cityMarkers: true, cityNames: true, citySupplyText: false, guards: false, fronts: true, unitFlags: true, leaders: true,
  silos: true, missiles: true, sams: true, airDefense: true,
  borders: true, terrainTint: false, relief: true, shores: true, unrest: true, unifiedAlliances: false, allianceOneColour: true,
});

/** Colours only: flat country colours with city markers, silos, missiles and SAM launchers. */
export const COLOURS_ONLY: Readonly<DisplaySettings> = Object.freeze({
  populationDensity: false, biomeMap: false, politicalUnderlay: false, countryNames: false, countryNamesOnly: false, capitals: true, zoomLabels: true, countryFlagsOnly: false, cityMarkers: true, cityNames: false, citySupplyText: false, guards: false, fronts: false, unitFlags: false, leaders: false,
  silos: true, missiles: true, sams: true, airDefense: false,
  borders: false, terrainTint: false, relief: false, shores: false, unrest: false, unifiedAlliances: false, allianceOneColour: false,
});

/** Clean: colours, names and borders only. */
export const CLEAN_DISPLAY: Readonly<DisplaySettings> = Object.freeze({ ...COLOURS_ONLY, countryNames: true, borders: true, silos: false, missiles: false, sams: false, cityMarkers: false });

/** Battle: fronts, units and missiles on; population and biomes off. */
export const BATTLE_DISPLAY: Readonly<DisplaySettings> = Object.freeze({ ...FULL_DISPLAY, populationDensity: false, biomeMap: false, politicalUnderlay: false, fronts: true, missiles: true, silos: true, sams: true, airDefense: true });

export type DisplayPreset = "full" | "colours" | "clean" | "battle" | "custom";

export const DISPLAY_KEYS = Object.keys(FULL_DISPLAY) as DisplayKey[];

const same = (a: DisplaySettings, b: Readonly<DisplaySettings>) => DISPLAY_KEYS.every((k) => a[k] === b[k]);

export function presetOf(s: DisplaySettings): DisplayPreset {
  if (same(s, FULL_DISPLAY)) return "full";
  if (same(s, COLOURS_ONLY)) return "colours";
  if (same(s, CLEAN_DISPLAY)) return "clean";
  if (same(s, BATTLE_DISPLAY)) return "battle";
  return "custom";
}

/** Map-texture layers: changing one of these repaints the territory colours. */
export type MapLayers = Pick<DisplaySettings, "borders" | "terrainTint" | "relief" | "shores" | "unrest"> & Partial<Pick<DisplaySettings, "unifiedAlliances" | "allianceOneColour">>;

export const STORAGE_KEY = "landgrab.displaySettings";

/** Reads saved settings; unknown or missing keys fall back to the full look. */
export function parseDisplaySettings(raw: string | null | undefined): DisplaySettings {
  const out: DisplaySettings = { ...FULL_DISPLAY };
  if (!raw) return out;
  try {
    const v: unknown = JSON.parse(raw);
    if (v && typeof v === "object") {
      for (const k of DISPLAY_KEYS) {
        const b = (v as Record<string, unknown>)[k];
        if (typeof b === "boolean") out[k] = b;
      }
    }
  } catch { /* corrupt value: keep defaults */ }
  return out;
}

export function loadDisplaySettings(): DisplaySettings {
  try { return parseDisplaySettings(localStorage.getItem(STORAGE_KEY)); } catch { return { ...FULL_DISPLAY }; }
}

export function saveDisplaySettings(s: DisplaySettings) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(s)); } catch { /* storage unavailable */ }
}

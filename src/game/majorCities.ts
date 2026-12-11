import type { CapitalLocation } from "./capitals.data";
import { MODERN_CITIES, ERA_CITIES, type CityPoint } from "./majorCities.data";

/** Earliest year the curated tables cover; older scenarios keep their hand-made cities. */
export const MAJOR_CITIES_FROM_YEAR = 1500;

/** Maps whose realms are provinces, counties, corporations or states keep their own city tables. */
const EXCLUDED_SOURCES = new Set(["ukIrelandCounties", "philippinesProvinces", "corporate2100", "usaStates"]);

/** Scenario empire names -> SimpleMaps country names used as MODERN_CITIES keys. */
const ALIASES: Record<string, string> = {
  "USA": "United States", "United States of America": "United States", "UK": "United Kingdom",
  "Côte d'Ivoire": "Côte d’Ivoire", "Ivory Coast": "Côte d’Ivoire", "Central African Rep.": "Central African Republic",
  "Vatican": "Vatican City", "Micronesia": "Micronesia, Federated States of", "Marshall Is.": "Marshall Islands",
  "N. Mariana Is.": "Northern Mariana Islands", "U.S. Virgin Is.": "U.S. Virgin Islands", "US Virgin Islands": "U.S. Virgin Islands",
  "Saint Helena": "Saint Helena, Ascension, and Tristan da Cunha", "Falkland Is.": "Falkland Islands (Islas Malvinas)",
  "Falkland Islands": "Falkland Islands (Islas Malvinas)", "Cayman Is.": "Cayman Islands", "British Virgin Is.": "Virgin Islands, British",
  "Turks and Caicos Is.": "Turks and Caicos Islands", "eSwatini": "Eswatini", "Swaziland": "Eswatini", "S. Sudan": "South Sudan",
  "South Korea": "Korea, South", "North Korea": "Korea, North", "Solomon Is.": "Solomon Islands",
  "São Tomé and Principe": "Sao Tome and Principe", "São Tomé and Príncipe": "Sao Tome and Principe",
  "St. Vin. and Gren.": "Saint Vincent and the Grenadines", "St. Kitts and Nevis": "Saint Kitts and Nevis", "Cook Is.": "Cook Islands",
  "W. Sahara": "Western Sahara", "Macedonia": "North Macedonia", "Palestine": "West Bank", "Gambia": "Gambia, The",
  "Bahamas": "Bahamas, The", "St. Pierre and Miquelon": "Saint Pierre and Miquelon", "Wallis and Futuna Is.": "Wallis and Futuna",
  "St-Martin": "Saint Martin", "St-Barthélemy": "Saint Barthelemy", "Fr. Polynesia": "French Polynesia", "Eq. Guinea": "Equatorial Guinea",
  "Dominican Rep.": "Dominican Republic", "Faeroe Is.": "Faroe Islands", "Faroe Is.": "Faroe Islands", "N. Cyprus": "Northern Cyprus",
  "Dem. Rep. Congo": "Congo (Kinshasa)", "DR Congo": "Congo (Kinshasa)", "Democratic Republic of the Congo": "Congo (Kinshasa)",
  "Congo": "Congo (Brazzaville)", "Republic of the Congo": "Congo (Brazzaville)", "Macao": "Macau", "Myanmar": "Burma",
  "Bosnia and Herz.": "Bosnia and Herzegovina", "Bosnia": "Bosnia and Herzegovina", "Antigua and Barb.": "Antigua and Barbuda",
  "Czech Republic": "Czechia", "East Timor": "Timor-Leste", "Cape Verde": "Cabo Verde", "Brunei Darussalam": "Brunei",
  "Aland": "Åland", "Aland Islands": "Åland", "Curacao": "Curaçao", "Sint Maarten (Dutch part)": "Sint Maarten",
};

const loc = ([name, lon, lat]: CityPoint): CapitalLocation => ({ name, lon, lat });

export interface MajorCities {
  /** Capital candidates in order: the period's real capital, then colonial or provisional seats. */
  capitals: CapitalLocation[];
  /** Other major cities ranked by size; later ones are backups when earlier ones are off the realm's land. */
  cities: CapitalLocation[];
  /** True when the entry is period-specific rather than the present-day list. */
  fromEra: boolean;
}

/** Era-appropriate capital and ranked major cities for a realm, or undefined when uncurated. */
export function majorCities(name: string, year: number, source?: string): MajorCities | undefined {
  if (!Number.isFinite(year) || year < MAJOR_CITIES_FROM_YEAR || (source && EXCLUDED_SOURCES.has(source))) return undefined;
  const modern = MODERN_CITIES[name] ?? MODERN_CITIES[ALIASES[name] ?? ""];
  const era = (ERA_CITIES[name] ?? ERA_CITIES[ALIASES[name] ?? ""])?.find(([from, to]) => year >= from && year < to);
  if (era) {
    const [, , caps, cities] = era;
    return {
      capitals: (caps.length ? caps : modern?.slice(0, 1) ?? []).map(loc),
      cities: (cities.length ? cities : modern?.slice(1) ?? []).map(loc),
      fromEra: true,
    };
  }
  if (!modern) return undefined;
  return { capitals: [loc(modern[0])], cities: modern.slice(1).map(loc), fromEra: false };
}

/** Year from which the present-day tables beat the older hand-made capital list. */
const PRESENT_DAY_FROM = 2000;

/** Capital candidates in priority order: period tables, then hand-made overrides (`legacy`), then present-day tables.
 * Present-day scenarios trust the curated present-day capital over the older list (Nay Pyi Taw, Dodoma, Gitega). */
export function capitalCandidates(m: MajorCities | undefined, legacy: CapitalLocation | undefined, year: number): CapitalLocation[] {
  const extra = legacy ? [legacy] : [];
  if (!m) return extra;
  return m.fromEra || year >= PRESENT_DAY_FROM ? [...m.capitals, ...extra] : [...extra, ...m.capitals];
}

/** ISO start date -> year (a missing date counts as the present day). */
export function scenarioYear(startDate?: string): number {
  const year = startDate ? Number.parseInt(startDate.slice(0, 4), 10) : NaN;
  return Number.isFinite(year) ? year : 2026;
}

import { wobble } from "./borderNoise";
// Napoleonic Europe (c. 1803–05), modelled on a period political map: ownership is
// approximated from modern vector borders with wobbled lon/lat cut-offs.
import type { HistoricCountry } from "./pacific1941.data";

const k = (name: string, faction: string, color: string, sources: string[] = []): HistoricCountry => ({ name, faction, color, sources });

export const COUNTRIES_1805: HistoricCountry[] = [
  k("France", "French", "#d4a3e3", ["France", "Belgium", "Luxembourg", "Monaco", "Andorra"]),
  k("Spain", "French", "#c79a58", ["Spain"]),
  k("Dutch Republic", "French", "#5aa832", ["Netherlands"]),
  k("Italy", "French", "#8cc6de"),
  k("Etruria", "French", "#c6b23a"),
  k("Switzerland", "French", "#e2a02a", ["Switzerland", "Liechtenstein"]),
  k("Bavaria", "French", "#7aa83a"),
  k("Westphalia", "French", "#f2b0e6"),
  k("Rhine States", "French", "#f1e6c6"),
  k("Great Britain", "Coalition", "#e8a62a", ["United Kingdom", "Ireland", "Isle of Man", "Jersey", "Guernsey", "Malta"]),
  k("Habsburg Empire", "Coalition", "#f0c33a", ["Austria", "Czechia", "Hungary", "Slovakia", "Slovenia", "Croatia"]),
  k("Russian Empire", "Coalition", "#7ea55e", ["Russia", "Belarus", "Lithuania", "Latvia", "Estonia", "Ukraine", "Georgia"]),
  k("Sweden", "Coalition", "#d9b26a", ["Sweden", "Finland", "Åland"]),
  k("Naples", "Coalition", "#d9a63a"),
  k("Sardinia", "Coalition", "#e07a6a"),
  k("Prussia", "Neutral", "#9a98d8"),
  k("Saxony", "Neutral", "#c98a4a"),
  k("Hanover", "Neutral", "#f2e3b0"),
  k("Denmark-Norway", "Neutral", "#e3d870", ["Denmark", "Norway", "Faeroe Is.", "Greenland", "Iceland"]),
    k("Portugal", "Neutral", "#8fd14f", ["Portugal"]),
  k("Papal States", "Neutral", "#b9a0e0", ["Vatican", "San Marino"]),
  k("Ottoman Empire", "Neutral", "#b5d65a", ["Turkey", "Greece", "Bulgaria", "Serbia", "Bosnia and Herz.", "Albania", "Macedonia", "Kosovo", "Cyprus", "N. Cyprus", "Syria", "Lebanon", "Israel", "Palestine", "Jordan", "Iraq", "Egypt", "Libya", "Kuwait", "Algeria", "Tunisia"]),
  k("Moldavia", "Neutral", "#d8e07a", ["Moldova"]),
  k("Wallachia", "Neutral", "#e0e6a8"),
  k("Montenegro", "Neutral", "#3aa8d8", ["Montenegro"]),
  k("Morocco", "Neutral", "#efe8cc", ["Morocco", "W. Sahara"]),
  k("Persia", "Neutral", "#a8b88a", ["Iran", "Azerbaijan", "Armenia"]),
  k("Arabia", "Neutral", "#e6d9b8", ["Saudi Arabia"]),
];

const idx = (name: string) => COUNTRIES_1805.findIndex((c) => c.name === name);

export function countryOwner1805(source: string, rawLon: number, rawLat: number): number {
  const [lon, lat] = wobble(rawLon, rawLat);
  switch (source) {
    case "Germany":
      // Left bank of the Rhine was annexed by France.
      if (lat < 51.9 && lon < 7.6 - (lat - 47.6) * 0.33) return idx("France");
      if (lat > 53.9 && lon < 11) return idx("Denmark-Norway"); // Schleswig-Holstein
      if (lon >= 11.4 && lat >= 51.7 && !(lat > 53 && lon < 13.5)) return idx("Prussia");
      if (lat >= 52.3 && lon >= 7.3 && lon < 11.4) return idx("Hanover");
      if (lat >= 51 && lat < 52.3 && lon < 9.6) return idx("Westphalia");
      if (lat >= 50.2 && lat < 51.7 && lon >= 11.6) return idx("Saxony");
      if (lat < 50.3 && lon >= 10 && lon < 13.9) return idx("Bavaria");
      return idx("Rhine States");
    case "Poland":
      if (lat < 50.3 && lon >= 19) return idx("Habsburg Empire"); // Galicia
      if (lon >= 23.3) return idx("Russian Empire");
      return idx("Prussia");
    case "Russia":
      if (lon < 23 && lat < 56) return idx("Prussia"); // East Prussia
      break;
    case "Lithuania":
      if (lon < 22 && lat > 55.2) return idx("Prussia");
      break;
    case "Ukraine":
      if (lon < 26 && lat > 47.6) return idx("Habsburg Empire"); // eastern Galicia, Bukovina
      break;
    case "Romania":
      if (lon > 27.6 && lat < 45.2) return idx("Ottoman Empire"); // Dobruja
      if ((lon < 25.6 && lat > 45.5) || (lon < 22.6 && lat > 44.6)) return idx("Habsburg Empire"); // Transylvania, Banat
      if (lat > 45.6) return idx("Moldavia");
      return idx("Wallachia");
    case "Serbia":
      if (lat > 44.9) return idx("Habsburg Empire"); // Vojvodina
      break;
    case "Italy":
      if (lat < 41.4 && lon < 10) return idx("Sardinia");
      if (lat >= 43.8 && lon < 8.9) return idx("France"); // Piedmont, Liguria
      if (lat >= 45.2 && lon > 10.7) return idx("Habsburg Empire"); // Venetia, Tyrol
      if (lat > 42.4 && lat < 44.2 && lon > 9.8 && lon < 11.9) return idx("Etruria");
      if (lat >= 44.1) return idx("Italy");
      if (lat >= 41.6 || (lon < 13.2 && lat >= 41.3)) return idx("Papal States");
      return idx("Naples");
  }
  return COUNTRIES_1805.findIndex((c) => c.sources.includes(source));
}

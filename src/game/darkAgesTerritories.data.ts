import type { HistoricCountry } from "./pacific1941.data";
import type { RealmCapital } from "./capitalStart";
import { DARK_AGES_CAPITALS } from "./darkAges800.data";

const names = ["Frankish Empire", "Papal States", "Duchy of Benevento", "Venice", "Kingdom of Asturias", "Emirate of Cordoba", "Brittany", "Denmark", "Svear (Sweden)", "Norwegian Chiefdoms", "Mercia", "Northumbria", "Wessex", "Welsh Kingdoms", "Pictish Kingdom", "Dal Riata", "Ireland (Ui Neill)", "Munster", "Moravian Slavs", "Avar Remnants", "Croats", "First Bulgarian Empire", "Byzantine Empire", "East Slavic Tribes", "Khazar Khaganate", "Abbasid Caliphate", "Abkhazia", "Principality of Iberia", "Armenian Principalities", "Idrisids", "Rustamids", "Aghlabids", "Makuria", "Alodia", "Aksum", "Baltic Tribes", "Finnic Tribes", "Steppe Tribes", "Saharan Tribes", "Arabian Tribes"];
const palette = ["#b36365", "#d0b057", "#709c83", "#678eae", "#a882ac", "#ad8c63", "#86a768", "#5da4a3"];
export const DARK_AGES_COUNTRIES: HistoricCountry[] = names.map((name, i) => ({ name, color: palette[i % palette.length], faction: name, sources: [] }));
const renamed: Record<string, string> = { "Norway": "Norwegian Chiefdoms", "Wales": "Welsh Kingdoms", "Picts": "Pictish Kingdom", "Slavs of Moravia": "Moravian Slavs", "Avar Khaganate": "Avar Remnants", "Rus Slavs": "East Slavic Tribes", "Armenia": "Armenian Principalities" };
export const DARK_AGES_TERRITORY_CAPITALS: RealmCapital[] = [
  ...DARK_AGES_CAPITALS.filter((c) => !["Saxons", "Frisia", "Byzantine Sicily", "Kingdom of Georgia"].includes(c.realm)).map((c) => ({ ...c, realm: renamed[c.realm] ?? c.realm })),
  { realm: "Dal Riata", name: "Dunadd", lon: -5.48, lat: 56.09 }, { realm: "Abkhazia", name: "Kutaisi", lon: 42.7, lat: 42.25 },
  { realm: "Principality of Iberia", name: "Tbilisi", lon: 44.8, lat: 41.72 }, { realm: "Alodia", name: "Soba", lon: 32.6, lat: 15.5 },
];

/** Approximate AD 800 frontiers on a modern coastline; country names only identify atlas polygons. */
export function darkAgesOwner(source: string, lon: number, lat: number): number {
  let realm = "Steppe Tribes";
  if (["France", "Belgium", "Netherlands", "Luxembourg", "Germany", "Switzerland", "Austria", "Slovenia"].includes(source)) {
    realm = source === "France" && lon < -1.5 && lat > 47 ? "Brittany" : "Frankish Empire";
    if (source === "Germany" && lat > 54.4 && lon > 8.5) realm = "Denmark";
  } else if (source === "Italy" || source === "Malta") {
    realm = lat < 38.5 || lon > 16 && lat < 41 ? "Byzantine Empire" : lat < 42 ? "Duchy of Benevento" : lat < 44 && lon > 11.5 ? "Papal States" : "Frankish Empire";
    if (lon > 12 && lon < 12.65 && lat > 45.2 && lat < 45.7) realm = "Venice";
  } else if (["Spain", "Portugal", "Andorra"].includes(source)) realm = lat > 42.5 && lon < -2 ? "Kingdom of Asturias" : lat > 42.2 && lon > 0 ? "Frankish Empire" : "Emirate of Cordoba";
  else if (["United Kingdom", "UK"].includes(source)) realm = lat > 55 ? lon < -4.5 ? "Dal Riata" : "Pictish Kingdom" : lat > 53.4 ? "Northumbria" : lon < -3 && lat > 51.3 ? "Welsh Kingdoms" : lat < 51.5 ? "Wessex" : "Mercia";
  else if (source === "Ireland") realm = lat < 52.8 ? "Munster" : "Ireland (Ui Neill)";
  else if (source === "Denmark") realm = "Denmark";
  else if (source === "Sweden") realm = lat < 61 ? "Svear (Sweden)" : "Finnic Tribes";
  else if (source === "Norway") realm = "Norwegian Chiefdoms";
  else if (["Finland", "Estonia"].includes(source)) realm = "Finnic Tribes";
  else if (["Latvia", "Lithuania"].includes(source)) realm = "Baltic Tribes";
  else if (["Poland", "Belarus", "Ukraine", "Russia"].includes(source)) realm = lat < 49 && lon > 34 ? "Khazar Khaganate" : "East Slavic Tribes";
  else if (["Czechia", "Slovakia"].includes(source)) realm = "Moravian Slavs";
  else if (source === "Hungary") realm = lon < 18 ? "Frankish Empire" : "Avar Remnants";
  else if (["Croatia", "Bosnia and Herz.", "Serbia", "Montenegro", "Kosovo"].includes(source)) realm = "Croats";
  else if (["Bulgaria", "Romania", "Moldova"].includes(source)) realm = "First Bulgarian Empire";
  else if (["Greece", "Albania", "Macedonia", "Cyprus", "N. Cyprus"].includes(source)) realm = "Byzantine Empire";
  else if (source === "Turkey") realm = lon > 38 ? "Armenian Principalities" : lon > 34 && lat < 38 ? "Abbasid Caliphate" : "Byzantine Empire";
  else if (source === "Georgia") realm = lon < 43.3 ? "Abkhazia" : "Principality of Iberia";
  else if (source === "Armenia") realm = "Armenian Principalities";
  else if (source === "Azerbaijan") realm = lat > 41.5 ? "Khazar Khaganate" : "Abbasid Caliphate";
  else if (["Iraq", "Iran", "Syria", "Lebanon", "Jordan", "Israel", "Palestine", "Egypt", "Kuwait", "Bahrain", "Qatar"].includes(source)) realm = "Abbasid Caliphate";
  else if (["Saudi Arabia", "Yemen", "Oman", "United Arab Emirates"].includes(source)) realm = lon < 41 && lat > 19 ? "Abbasid Caliphate" : "Arabian Tribes";
  else if (source === "Morocco") realm = lat > 29 ? "Idrisids" : "Saharan Tribes";
  else if (source === "Algeria") realm = lat > 30 ? "Rustamids" : "Saharan Tribes";
  else if (source === "Tunisia" || source === "Libya" && lat > 29) realm = "Aghlabids";
  else if (["Sudan", "S. Sudan"].includes(source)) realm = lat > 18 ? "Makuria" : lat > 13 ? "Alodia" : "Saharan Tribes";
  else if (["Ethiopia", "Eritrea", "Djibouti"].includes(source)) realm = "Aksum";
  else if (lon < 25 && lat < 30) realm = "Saharan Tribes";
  return names.indexOf(realm);
}
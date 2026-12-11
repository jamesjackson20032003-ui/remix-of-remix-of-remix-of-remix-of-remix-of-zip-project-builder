// Sub-culture tables per map source. Seeds are [name, lon, lat, radiusDegrees?].
// A cell of the ruler's starting land joins the nearest seed within its radius;
// everything else keeps the ruler's own culture. Rulers missing on a map are skipped.
import type { Scenario } from "./scenarios";

export type Seed = [name: string, lon: number, lat: number, r?: number];
export interface CultureRow {
  ruler: string;
  cultures: Seed[];
}
export interface CultureTable {
  rows: CultureRow[];
  /** Cultures that started under A get extra unrest when held by B. */
  rivals?: [string, string][];
}

const r = (ruler: string, ...cultures: Seed[]): CultureRow => ({ ruler, cultures });

const SCOTLAND: Seed = ["Scotland", -4.2, 57, 3.5];
const WALES: Seed = ["Wales", -3.7, 52.3, 1.3];
const CORNWALL: Seed = ["Cornwall", -4.9, 50.4, 0.8];
const BRITTANY: Seed = ["Brittany", -3, 48.1, 1.5];
const OCCITANIA: Seed = ["Occitania", 2, 43.7, 2.2];
const CORSICA: Seed = ["Corsica", 9.1, 42.1, 0.8];
const ALSACE: Seed = ["Alsace", 7.5, 48.4, 0.9];
const CATALONIA: Seed = ["Catalonia", 1.6, 41.8, 1.3];
const BASQUE: Seed = ["Basque Country", -2.6, 43.1, 0.8];
const GALICIA_ES: Seed = ["Galicia", -8, 42.8, 1.2];
const SICILY: Seed = ["Sicily", 14.1, 37.5, 1.5];
const SOUTH_TYROL: Seed = ["South Tyrol", 11.4, 46.6, 0.6];
const SARDINIA: Seed = ["Sardinia", 9, 40, 1.2];
const BAVARIA: Seed = ["Bavaria", 11.5, 48.7, 1.8];
const SAXONY: Seed = ["Saxony", 13.3, 51, 1];
const TATARSTAN: Seed = ["Tatarstan", 50.5, 55.5, 2];
const CHECHNYA: Seed = ["Chechnya", 45.7, 43.3, 0.8];
const KARELIA: Seed = ["Karelia", 33, 63.5, 3];
const KURD_TR: Seed = ["Kurdistan", 41.5, 38, 2.5];
const KURD_IQ: Seed = ["Kurdistan", 44, 36.3, 1.5];
const KURD_IR: Seed = ["Kurdistan", 46.5, 35.5, 1.5];
const AZERI_IR: Seed = ["Azerbaijan", 47, 38, 1.5];
const BALUCH_IR: Seed = ["Baluchistan", 61, 27.5, 2.5];
const UKRAINE: Seed = ["Ukraine", 31, 49, 5];
const MANCHURIA: Seed = ["Manchuria", 126, 45, 5];
const TIBET: Seed = ["Tibet", 88, 31.5, 6];
const XINJIANG: Seed = ["Xinjiang", 85, 41, 7];
const INNER_MONGOLIA: Seed = ["Inner Mongolia", 112, 42, 4];
const AINU: Seed = ["Ainu", 143, 43.3, 1.8];
const TEXAS: Seed = ["Texas", -99, 31.5, 5];
const CALIFORNIA: Seed = ["California", -120, 37, 4];
const YUCATAN: Seed = ["Yucatan", -89, 20.5, 2];
const BAJA: Seed = ["Baja California", -114, 30, 3];
const CHIAPAS: Seed = ["Chiapas", -92.5, 16.5, 1.5];

export const CULTURE_TABLES: Partial<Record<NonNullable<Scenario["map"]["source"]>, CultureTable>> = {
  roman117: { rows: [r("Roman Empire", ["Gaul", 2.5, 47, 6], ["Judaea", 35.2, 31.8, 1.5], ["Britons", -2, 52, 3], ["Dacians", 24, 46, 2.5], ["Egyptians", 31, 27, 4], ["Berbers", 5, 34, 7]), r("Parthian Empire", ["Mesopotamians", 44, 33, 3])] },
  mali1325: { rows: [r("Mali Empire", ["Wolof", -15.5, 15, 2], ["Songhai", 0, 16, 2], ["Tuareg", -2, 18, 3]), r("Mamluk Sultanate", ["Copts", 31, 27, 3])] },
  africa1960: { rows: [r("French Empire", ["Algerians", 3, 35, 6], ["Afar", 42.5, 11.5, 2]), r("Portuguese Empire", ["Angolans", 17, -12, 7], ["Mozambicans", 35, -18, 7]), r("Federation of Rhodesia and Nyasaland", ["Shona", 30, -19, 4], ["Chewa", 34, -13, 4], ["Bemba", 29, -10, 4]), r("Ethiopia", ["Eritreans", 39, 15, 2]), r("South Africa", ["Ovambo", 16, -18, 4])] },
  darkAges800: { rows: [r("Frankish Empire", ["Gauls", 2, 47, 5]), r("Abbasid Caliphate", ["Persians", 48, 33, 5]), r("Byzantine Empire", ["Greeks", 23, 38, 5])] },
  europe1939: {
    rows: [
      r("UK", SCOTLAND, WALES, CORNWALL),
      r("France", BRITTANY, OCCITANIA, CORSICA, ALSACE),
      r("Germany", BAVARIA, ["Austria", 14.5, 47.5, 2.2], ["Bohemia", 14.5, 49.9, 1.6], ["Prussia", 20.5, 54.3, 2], SAXONY),
      r("Italy", SICILY, SOUTH_TYROL, SARDINIA),
      r("Spain", CATALONIA, BASQUE, GALICIA_ES),
      r("USSR", UKRAINE, ["Georgia", 43.5, 42, 1.5], ["Armenia", 44.8, 40.2, 0.9], KARELIA, TATARSTAN),
      r("Yugoslavia", ["Croatia", 16, 45.4, 1.4], ["Slovenia", 14.8, 46.1, 0.7], ["Serbia", 20.8, 44, 1.6], ["Macedonia", 21.7, 41.6, 1], ["Bosnia", 17.8, 44, 1.2]),
      r("Poland", ["West Ukraine", 25, 49.5, 2], ["Belarus", 26.5, 52.8, 2], ["Silesia", 18.8, 50.2, 0.8]),
      r("Romania", ["Transylvania", 24, 46.5, 1.8], ["Bessarabia", 28.5, 47, 1.4]),
      r("Hungary", ["Slovakia", 21, 48.5, 1], ["Transylvania", 23, 47.5, 1]),
      r("Baltics", ["Estonia", 25.5, 58.7, 1.5], ["Latvia", 24.8, 56.9, 1.5], ["Lithuania", 23.8, 55.3, 1.5]),
      r("Turkey", KURD_TR, ["Armenia", 43, 40, 1]),
      r("Iraq", KURD_IQ),
      r("Iran", KURD_IR, AZERI_IR, BALUCH_IR),
    ],
  },
  modern: {
    rows: [
      r("UK", SCOTLAND, WALES, ["Northern Ireland", -6.7, 54.6, 1.2], CORNWALL),
      r("Spain", CATALONIA, BASQUE, GALICIA_ES),
      r("France", BRITTANY, CORSICA, OCCITANIA, ALSACE),
      r("Italy", SOUTH_TYROL, SARDINIA, SICILY),
      r("Germany", BAVARIA, SAXONY),
      r("Belgium", ["Flanders", 4, 51, 0.6], ["Wallonia", 5, 50.3, 0.7]),
      r("Russia", TATARSTAN, CHECHNYA, KARELIA, ["Kaliningrad", 21, 54.7, 0.8]),
      r("Ukraine", ["Crimea", 34.2, 45.2, 1.2], ["Donbas", 38.5, 48.2, 1.3], ["Transcarpathia", 23, 48.4, 0.6]),
      r("Serbia", ["Kosovo", 20.9, 42.6, 0.6], ["Vojvodina", 20, 45.4, 0.9]),
      r("Moldova", ["Transnistria", 29.4, 47.2, 0.5], ["Gagauzia", 28.6, 46.3, 0.4]),
      r("Georgia", ["Abkhazia", 41.2, 43, 0.6], ["South Ossetia", 44, 42.3, 0.4]),
      r("Turkey", KURD_TR),
    ],
  },
  pacific1941: {
    rows: [
      r("Japan", ["Korea", 127.5, 37.5, 4], ["Taiwan", 121, 23.7, 1.5], MANCHURIA, ["Ryukyu", 127.8, 26.3, 1.5], AINU),
      r("China", MANCHURIA, TIBET, XINJIANG, INNER_MONGOLIA, ["Guangdong", 113.3, 23.2, 2]),
      r("Indochina", ["Vietnam", 106, 16, 4], ["Cambodia", 104.9, 12.5, 2], ["Laos", 102.5, 19.5, 2]),
      r("UK", ["Burma", 96, 21, 5], ["Malaya", 102, 4, 2.5], ["Hong Kong", 114.2, 22.3, 0.4], ["Borneo", 116, 5, 2.5]),
      r("Dutch East Indies", ["Java", 110, -7.4, 3], ["Sumatra", 101.5, 0, 4], ["Borneo", 113.5, -0.5, 4], ["Celebes", 120.5, -2, 3]),
      r("USA", ["Hawaii", -157, 20.5, 3], ["Philippines", 122, 12, 6]),
    ],
  },
  napoleon1805: {
    rows: [
      r("France", BRITTANY, OCCITANIA, ALSACE, ["Flanders", 3.5, 50.8, 1.2], CORSICA),
      r("Spain", CATALONIA, BASQUE, GALICIA_ES, ["Andalusia", -4.8, 37.4, 2]),
      r("Habsburg Empire", ["Bohemia", 15, 49.8, 1.8], ["Hungary", 19.5, 47.2, 2.8], ["Tyrol", 11.3, 47, 1], ["Croatia", 16, 45.4, 1.4], ["Galicia", 22, 49.8, 2]),
      r("Prussia", ["Silesia", 17, 51, 1.3], ["Poland", 19, 52.5, 2.5], ["Westphalia", 8, 51.8, 1]),
      r("Russian Empire", ["Finland", 26, 62.5, 4], ["Poland", 25, 53, 2.5], UKRAINE, ["Baltics", 24.5, 57, 2.5]),
      r("Ottoman Empire", ["Serbia", 20.8, 44, 1.6], ["Greece", 22, 39, 2.5], ["Bulgaria", 25, 42.7, 2], ["Egypt", 31, 27, 5]),
      r("Great Britain", SCOTLAND, ["Ireland", -8, 53.2, 3], WALES),
      r("Sweden", ["Finland", 26, 62.5, 4], ["Norway", 9, 61, 3]),
    ],
  },
  korea1950: {
    rows: [
      r("North Korea", ["Pyongan", 125.8, 39.8, 1], ["Hamgyong", 129, 41.3, 1.5], ["Hwanghae", 125.6, 38.3, 0.8]),
      r("South Korea", ["Gyeongsang", 128.7, 35.8, 1], ["Jeolla", 126.9, 35.2, 0.9], ["Jeju", 126.5, 33.4, 0.5]),
      r("China", ["Manchuria", 126, 44, 5], TIBET, INNER_MONGOLIA, XINJIANG),
      r("Soviet Union", UKRAINE, ["Kazakhs", 68, 48, 6], ["Siberia", 130, 60, 10]),
      r("Japan", AINU, ["Okinawa", 127.8, 26.3, 1.5]),
    ],
    rivals: [["North Korea", "South Korea"], ["South Korea", "North Korea"]],
  },
  china220: {
    rows: [
      r("Wei", ["Hebei", 115.5, 38.5, 2.5], ["Guanzhong", 108.5, 34.3, 2], ["Zhongyuan", 113.6, 34.7, 2]),
      r("Shu Han", ["Ba", 107, 30, 2], ["Shu", 104, 30.7, 2], ["Nanman", 102.7, 25, 3]),
      r("Eastern Wu", ["Yue", 119, 26, 3], ["Jing", 112, 29.5, 2.5], ["Jiangdong", 119.5, 31.5, 2]),
      r("Goguryeo", ["Buyeo", 125.5, 43.5, 2], ["Okjeo", 129, 41, 1.5], ["Yemaek", 127.5, 38, 1.5]),
      r("Xianbei", ["Duan", 120, 41.5, 2], ["Murong", 122, 43, 2.5], ["Tuoba", 112, 41, 3]),
      r("Qiang", ["Di", 104.5, 33.5, 2], ["Jiang", 100, 35, 3]),
      r("Baekje", ["Mahan", 126.9, 36, 1.2]),
      r("Silla", ["Jinhan", 129, 36, 1], ["Byeonhan", 128.3, 35.2, 0.8]),
    ],
  },
  civilWar1861: {
    rows: [
      r("Union", ["New England", -71.5, 43.5, 3], ["Midwest", -88, 41.5, 4], ["Pennsylvania", -77.5, 40.9, 1.8], CALIFORNIA),
      r("Confederacy", TEXAS, ["Appalachia", -82, 36.8, 2], ["Louisiana", -92, 31, 2], ["Florida", -81.7, 28.5, 2.5], ["Deep South", -87, 32.6, 2.5]),
      r("Indian Territory", ["Cherokee", -95, 36.2, 1], ["Choctaw", -95.5, 34.5, 1], ["Creek", -96, 35.4, 0.8]),
      r("Dakota Territory", ["Sioux", -100.5, 44.5, 4]),
      r("Utah Territory", ["Deseret", -111.8, 40.5, 3]),
      r("New Mexico Territory", ["Hispano", -106, 35.5, 2], ["Navajo", -109, 36, 2], ["Apache", -109, 33, 2]),
      r("Canada", ["Quebec", -72, 47, 4], ["Maritimes", -64, 45.8, 2.5], ["Prairies", -105, 52, 6]),
      r("Mexico", YUCATAN, BAJA, CHIAPAS),
    ],
  },
  americas: {
    rows: [
      r("Canada", ["Quebec", -72, 50, 6], ["Nunavut", -90, 66, 12], ["Alberta", -114, 54.5, 4]),
      r("USA", TEXAS, CALIFORNIA, ["Hawaii", -157, 20.5, 3], ["Alaska", -152, 64, 12]),
      r("Mexico", YUCATAN, CHIAPAS, BAJA),
      r("Brazil", ["Rio Grande do Sul", -53, -29.8, 3], ["Bahia", -41.7, -12.5, 4], ["Amazonia", -63, -4, 9]),
      r("Argentina", ["Patagonia", -68, -45, 7], ["Cuyo", -68.5, -33, 3]),
      r("Peru", ["Quechua", -73, -13.5, 4]),
      r("Bolivia", ["Quechua", -65.5, -19, 2], ["Aymara", -68.3, -17, 2]),
      r("Ecuador", ["Quechua", -78.5, -1.5, 2]),
      r("Chile", ["Mapuche", -72.5, -38.5, 2.5]),
      r("Paraguay", ["Guarani", -56.5, -25.5, 2.5]),
      r("Guatemala", ["Maya", -91, 15.6, 1.5]),
      r("Colombia", ["Antioquia", -75.5, 6.7, 1.8]),
      r("Venezuela", ["Zulia", -72, 10, 1.5]),
    ],
  },
  britishIsles: {
    rows: [
      r("England", ["Cornwall", -4.9, 50.4, 0.6], ["Northumbria", -1.8, 54.9, 1], ["Wessex", -2, 51, 1], ["Mercia", -1.8, 52.6, 1], ["East Anglia", 1, 52.5, 0.8]),
      r("Scotland", ["Highlands", -4.8, 57.4, 1.4], ["Lowlands", -3.8, 55.7, 1], ["Orkney", -3, 59, 0.6]),
      r("Northern Ireland", ["Ulster", -6.7, 54.6, 0.6]),
      r("Ireland", ["Munster", -8.6, 52.3, 1.2], ["Connacht", -9, 53.7, 1.1], ["Leinster", -6.8, 53.1, 1.1]),
      r("France", BRITTANY, ["Normandy", -0.5, 49, 1]),
      r("Isle of Man", ["Mann", -4.5, 54.2, 0.4]),
    ],
  },
  asiaModern: {
    rows: [
      r("China", TIBET, XINJIANG, INNER_MONGOLIA, MANCHURIA),
      r("India", ["Kashmir", 75.5, 34, 1.8], ["Punjab", 75.5, 31, 1.5], ["Nagaland", 94.4, 26, 0.7], ["Tamil Nadu", 78.5, 11, 2], ["Assam", 92.8, 26.2, 1.3], ["Bengal", 88, 23.5, 1.5]),
      r("Russia", TATARSTAN, CHECHNYA, ["Buryatia", 109, 53, 4], ["Siberia", 95, 62, 12]),
      r("Myanmar", ["Shan", 98, 21.5, 2], ["Kachin", 97.5, 26, 1.5], ["Karen", 97.5, 17, 1.2], ["Rakhine", 93.5, 19.5, 1.5]),
      r("Indonesia", ["Aceh", 96.5, 4.5, 1.5], ["Papua", 138, -4.5, 5], ["Bali", 115.2, -8.4, 0.6], ["Java", 110, -7.4, 3]),
      r("Pakistan", ["Balochistan", 65.5, 28, 3.5], ["Sindh", 68.5, 26, 2.2], ["Pashtunistan", 71.5, 33.5, 2]),
      r("Afghanistan", ["Pashtun", 66, 31.5, 3], ["Tajik", 70, 36.5, 2.5], ["Hazara", 66.5, 34.3, 1.5], ["Uzbek", 66.5, 36.6, 1.3]),
      r("Iran", KURD_IR, AZERI_IR, BALUCH_IR),
      r("Iraq", KURD_IQ),
      r("Turkey", KURD_TR),
      r("Philippines", ["Moro", 124.5, 7.5, 2.5]),
      r("Thailand", ["Pattani", 101.3, 6.6, 0.8]),
      r("Sri Lanka", ["Tamil Eelam", 80.4, 9.2, 0.9]),
      r("Vietnam", ["Montagnard", 108, 13.5, 1.5], ["Cham", 108.9, 11.6, 0.8]),
    ],
  },
  usaStates: {
    rows: [
      r("Texas", ["Tejano", -98.5, 27.5, 2]),
      r("Louisiana", ["Cajun", -92.2, 30.2, 0.9]),
      r("New Mexico", ["Hispano", -106, 35.8, 1.2], ["Navajo", -108.5, 36, 1]),
      r("Oklahoma", ["Cherokee", -95, 36, 0.9], ["Choctaw", -95.5, 34.5, 0.9]),
      r("Utah", ["Deseret", -111.8, 40.5, 1.2]),
      r("Hawaii", ["Kingdom of Hawaii", -157.5, 21, 3]),
      r("Alaska", ["Alaska Native", -160, 64, 7]),
      r("Florida", ["Seminole", -81, 26.5, 1.2]),
      r("California", ["Baja", -116, 33, 1.2]),
    ],
  },
};

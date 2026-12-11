import type { HistoricCountry } from "./pacific1941.data";
import type { RealmCapital } from "./capitalStart";
import { withinBorder } from "./referenceBorders.data";
import type { Position } from "./boundaryGeometry";

export const UMAYYAD_BOUNDS = { west: -12, east: 78, south: 12, north: 55 };
// Reference-scale extent, not surveyed borders. The map represents the late
// Umayyad realm before the Abbasid takeover, rather than an AD 800 snapshot.
const caliphate: Position[] = [
  [-10, 35], [-9.5, 42.1], [-8, 42.6], [-6.8, 42.5], [-5.7, 42.4], [-4.9, 42.7], [-4, 42.7],
  [-3.1, 43], [-1.7, 43.3], [-.5, 42.8], [.6, 42.7], [1.7, 42.5], [2.7, 42.8],
  [3.5, 43.4], [4.1, 43.6], [4.5, 43.1], [5, 40], [8, 37.5], [12, 35.5], [17, 34],
  [24, 33], [29, 33], [33, 35], [35.2, 36.2], [35.7, 36.9], [36.5, 37.1], [37, 37.6],
  [37.8, 38], [38.8, 38.2], [39.8, 39], [40.7, 39.4], [41.5, 40.2], [42.6, 40.8],
  [43.4, 41.2], [44.6, 41.5], [45.3, 41.2], [46.6, 41.5], [47.5, 42], [48.4, 42.2],
  [49.4, 41], [51, 38], [54, 39], [56.5, 40.5], [58, 41.5], [60.4, 42.2], [62, 42.5],
  [63.8, 41.7], [65.1, 41.1], [66.4, 40.5], [68, 40.9], [69.5, 41.5], [70.6, 41],
  [71.4, 40.1], [70.4, 39], [70.9, 38.2], [71.5, 37.4], [70.5, 36.5], [69.5, 35.8],
  [69.2, 34.8], [68.2, 34.2], [67.3, 33.7], [67.8, 32.4], [68.6, 31.8], [69.7, 30.7],
  [70.8, 29.6], [71.6, 28.2], [70.9, 27.5], [70.2, 26.8], [69.2, 25.5], [67.8, 24],
  [65, 23], [60, 23], [57, 22], [59.5, 18], [54, 15], [48, 12], [43, 12],
  [41, 16], [39, 20], [36.5, 23], [34, 24], [32.7, 24], [31.4, 24.8], [30, 25.4],
  [28, 27.2], [25, 28.1], [22, 28.8], [19.5, 29.1], [17, 28.6], [14, 28.8],
  [11.5, 29.5], [9, 30.1], [6.5, 31], [4, 31.5], [1.5, 32.1], [-1, 32.4],
  [-3.5, 31.5], [-5, 30.5], [-6.5, 29.4], [-8, 28.7], [-10, 29],
];
const franks: Position[] = [[-6, 44], [-5, 49], [2, 52.5], [5.5, 53.3], [7, 53.1], [7.3, 51.5], [8.4, 51], [9.2, 50], [10.4, 49.6], [11.2, 48.7], [12.6, 48.4], [13.5, 47.7], [12.1, 46.6], [10.4, 46.5], [8, 46], [6.8, 45.7], [6.4, 44.5], [5.5, 43.2], [4, 43.7], [2, 43.8], [.5, 43], [-2, 43.5]];
const lombards: Position[] = [[6.8, 45.7], [8, 46], [10.4, 46.5], [12.1, 46.6], [13.6, 46.2], [13.4, 45.6], [12.5, 45.6], [11.8, 44.9], [11.3, 44.3], [12.2, 43.8], [13, 43.5], [14.2, 42.5], [16, 41.7], [16.7, 40.3], [16.1, 39], [15.4, 39.8], [14.4, 40.8], [13.8, 41.2], [13, 41.5], [12.5, 42.3], [11.8, 42.6], [11.2, 43.3], [9.5, 44.1], [8, 44.2], [7.2, 43.8]];
const byzantines: Position[] = [[18, 39], [20, 40], [21, 40.6], [23, 41], [24.5, 41.7], [26.4, 42], [28, 42.2], [30, 42.5], [34, 42.5], [38, 42], [41.5, 41.5], [42.6, 40.8], [41.5, 40.2], [40.7, 39.4], [39.8, 39], [38.8, 38.2], [37.8, 38], [37, 37.6], [36.5, 37.1], [35.7, 36.9], [35.2, 36.2], [33, 35], [30, 35], [27, 34], [23, 34], [20, 36]];
const asturias: Position[] = [[-9.6, 43.8], [-8, 44], [-5, 43.8], [-3, 43.5], [-3.1, 43], [-4, 42.7], [-4.9, 42.7], [-5.7, 42.4], [-6.8, 42.5], [-8, 42.6], [-9.5, 42.1]];
const names = ["Umayyad Caliphate", "Frankish Kingdom", "Byzantine Empire", "Kingdom of the Lombards", "Kingdom of Asturias", "First Bulgarian Empire", "Khazar Khaganate", "Avar Khaganate", "Makuria", "Aksum", "Saharan Tribes", "Germanic Tribes", "Slavic Tribes", "Steppe Tribes", "Indian Kingdoms"];
const colors = ["#71a65e", "#c87b9b", "#997cb2", "#cca359", "#74a8b6", "#ba665f", "#729e98", "#a39961"];
export const UMAYYAD_COUNTRIES: HistoricCountry[] = names.map((name, i) => ({ name, faction: name, sources: [], color: colors[i % colors.length] }));
export const UMAYYAD_CAPITALS: RealmCapital[] = [
  { realm: names[0], name: "Damascus", lon: 36.3, lat: 33.51 },
  { realm: names[1], name: "Paris", lon: 2.35, lat: 48.86 },
  { realm: names[2], name: "Constantinople", lon: 28.98, lat: 41.01 },
  { realm: names[3], name: "Pavia", lon: 9.16, lat: 45.18 },
  { realm: names[4], name: "Cangas de Onís", lon: -5.13, lat: 43.35 },
  { realm: names[5], name: "Pliska", lon: 27.12, lat: 43.37 },
  { realm: "Makuria", name: "Dongola", lon: 30.47, lat: 18.22 },
  { realm: "Aksum", name: "Aksum", lon: 38.72, lat: 14.13 },
];
export function umayyadOwner(source: string, lon: number, lat: number): number {
  let name = lon > 66 ? "Indian Kingdoms" : lat < 29 ? "Saharan Tribes" : lon < 14 ? "Germanic Tribes" : lon < 36 ? "Slavic Tribes" : "Steppe Tribes";
  if (withinBorder(lon, lat, caliphate)) name = names[0];
  else if (withinBorder(lon, lat, asturias)) name = names[4];
  else if (withinBorder(lon, lat, franks)) name = names[1];
  else if (withinBorder(lon, lat, lombards)) name = names[3];
  else if (withinBorder(lon, lat, byzantines) || ["Cyprus", "N. Cyprus", "Malta"].includes(source) || source === "Italy" && (lat < 38.5 || lon > 16.3 && lat < 40)) name = names[2];
  else if (withinBorder(lon, lat, [[22.5, 42], [24.5, 41.7], [28, 42.2], [29, 44], [27, 45.5], [24, 45], [22.4, 43.5]])) name = names[5];
  else if (withinBorder(lon, lat, [[14.8, 46], [17, 45], [20.5, 45.5], [23, 47], [22, 49], [19, 49.5], [16, 48.5]])) name = names[7];
  else if (withinBorder(lon, lat, [[34, 46], [39, 45], [43, 42.5], [48, 42.2], [49, 45], [48, 48], [42, 49], [37, 48.5]])) name = names[6];
  else if (["Sudan", "S. Sudan"].includes(source)) name = "Makuria";
  else if (["Ethiopia", "Eritrea", "Djibouti"].includes(source)) name = "Aksum";
  return names.indexOf(name);
}
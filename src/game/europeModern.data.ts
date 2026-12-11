// Present-day (2026) countries on the same Europe map window as the 1939 scenario.
// Each modern vector country is its own empire; tiny dependencies join a neighbor.
export type Bloc = "NATO" | "CSTO" | "Other";
export interface CountryModern {
  name: string;
  bloc: Bloc;
  color: string;
  sources: string[];
}

const c = (name: string, bloc: Bloc, color: string, sources: string[] = [name]): CountryModern => ({ name, bloc, color, sources });

export const COUNTRIES_MODERN: CountryModern[] = [
  c("UK", "NATO", "#c0392b", ["United Kingdom", "Jersey", "Guernsey", "Isle of Man"]),
  c("France", "NATO", "#2f5fa8", ["France", "Monaco", "Andorra"]),
  c("Germany", "NATO", "#5d6166"),
  c("Italy", "NATO", "#3c9a5f", ["Italy", "Vatican", "San Marino"]),
  c("Spain", "NATO", "#e0a52f"),
  c("Portugal", "NATO", "#2e7d4f"),
  c("Netherlands", "NATO", "#e67e22"),
  c("Belgium", "NATO", "#d4b03a"),
  c("Luxembourg", "NATO", "#6fb3c9"),
  c("Denmark", "NATO", "#c7484a", ["Denmark", "Faeroe Is.", "Greenland"]),
  c("Norway", "NATO", "#9c3b3b"),
  c("Sweden", "NATO", "#e8c547"),
  c("Finland", "NATO", "#c9d3d6", ["Finland", "Åland"]),
  c("Poland", "NATO", "#d9d2c3"),
  c("Czechia", "NATO", "#4e78a6"),
  c("Slovakia", "NATO", "#8c7f70"),
  c("Hungary", "NATO", "#7c9a4c"),
  c("Romania", "NATO", "#d6b23c"),
  c("Bulgaria", "NATO", "#5f8f5a"),
  c("Greece", "NATO", "#5b8fc7"),
  c("Turkey", "NATO", "#b5483a"),
  c("Albania", "NATO", "#a33a3a"),
  c("Croatia", "NATO", "#3d5f9e"),
  c("Slovenia", "NATO", "#6aa38c"),
  c("Montenegro", "NATO", "#9e6b3a"),
  c("North Macedonia", "NATO", "#e07a3a", ["Macedonia"]),
  c("Estonia", "NATO", "#4a90b8"),
  c("Latvia", "NATO", "#8a3c4a"),
  c("Lithuania", "NATO", "#c4a23a"),
  c("Austria", "Other", "#d05a5a"),
  c("Switzerland", "Other", "#c84b4b", ["Switzerland", "Liechtenstein"]),
  c("Ireland", "Other", "#4f9a62"),
  c("Serbia", "Other", "#8e5a6a"),
  c("Bosnia", "Other", "#3f6aa0", ["Bosnia and Herz."]),
  c("Kosovo", "Other", "#6a8ec2"),
  c("Moldova", "Other", "#c8a65a"),
  c("Ukraine", "Other", "#3f7fc4"),
  c("Belarus", "CSTO", "#7a9a6a"),
  c("Russia", "CSTO", "#8f3a3a"),
  c("Georgia", "Other", "#b05a5a"),
  c("Armenia", "CSTO", "#c27a3a"),
  c("Azerbaijan", "Other", "#3a8ab0"),
  c("Kazakhstan", "CSTO", "#5ab0c0"),
  c("Cyprus", "Other", "#d49a4a", ["Cyprus", "N. Cyprus"]),
  c("Malta", "Other", "#b8b0a0"),
  c("Morocco", "Other", "#a8463c", ["Morocco", "W. Sahara"]),
  c("Algeria", "Other", "#4c8a5a"),
  c("Tunisia", "Other", "#c25050"),
  c("Libya", "Other", "#6a7a4a"),
  c("Egypt", "Other", "#c9a86a"),
  c("Israel", "Other", "#5a7ac2"),
  c("Palestine", "Other", "#5c9a6a"),
  c("Lebanon", "Other", "#a06a5a"),
  c("Syria", "Other", "#8a6a8a"),
  c("Jordan", "Other", "#9a8a5a"),
  c("Iraq", "Other", "#8e7651"),
  c("Saudi Arabia", "Other", "#5f8a52"),
  c("Iran", "Other", "#7f8d62"),
];

export function countryOwnerModern(source: string, _lon: number, _lat: number): number {
  return COUNTRIES_MODERN.findIndex((k) => k.sources.includes(source));
}

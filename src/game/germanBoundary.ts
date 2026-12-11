import states from "./geodata/germany-states.json";
import { boundaryLookup } from "./boundaryGeometry";

const at = boundaryLookup(states.features);
const east = new Set(["DE-SN", "DE-ST", "DE-TH", "DE-BB", "DE-MV", "DE-BE"]);
export const germanStateAt = (lon: number, lat: number) => at(lon, lat)?.id;
export const isEasternGermanState = (lon: number, lat: number) => east.has(germanStateAt(lon, lat) ?? "");
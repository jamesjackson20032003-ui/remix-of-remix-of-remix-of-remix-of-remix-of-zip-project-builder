// Pure, offline ecological geography shared by simulation, CPU/GPU terrain and workers.
import { REFERENCE_HEIGHT, REFERENCE_RUNS, REFERENCE_WIDTH } from './biomeReference.data';
import { invertLocation, invertUsaLocation } from './projection';
import type { Terrain } from './terrain';

export const BIOME_NAMES = ['Temperate broadleaf forest', 'Tropical rainforest', 'Temperate steppe', 'Taiga', 'Arid desert', 'Tundra', 'Alpine tundra', 'Ice sheet and polar desert', 'Subtropical rainforest', 'Mediterranean vegetation', 'Monsoon forest', 'Xeric shrubland', 'Dry steppe', 'Semiarid desert', 'Grass savanna', 'Tree savanna', 'Subtropical dry forest', 'Montane forest'] as const;
export const BIOME_CAPACITY = [1.5, 1, 0.8, 0.4, 0.15, 0.03, 0.05, 0.005, 1.3, 1.1, 1.2, 0.18, 0.5, 0.25, 0.65, 0.8, 0.85, 0.35] as const;
// The reference's categorical colours are source data, not an RGB heuristic.
export const BIOME_RGB: readonly [number, number, number][] = [[146,216,71],[0,70,0],[245,231,89],[0,87,78],[129,66,41],[140,204,189],[149,174,210],[178,178,178],[6,104,6],[124,96,134],[89,129,89],[170,95,61],[136,111,51],[214,169,114],[193,189,62],[155,149,14],[96,122,34],[41,131,132]];
let reference: Uint8Array | undefined;
function referenceGrid() {
  if (reference) return reference;
  const encoded = atob(REFERENCE_RUNS), out = new Uint8Array(REFERENCE_WIDTH * REFERENCE_HEIGHT);
  let offset = 0;
  for (let i = 0; i < encoded.length; i += 3) {
    const length = encoded.charCodeAt(i + 1) + encoded.charCodeAt(i + 2) * 256;
    out.fill(encoded.charCodeAt(i), offset, offset + length); offset += length;
  }
  reference = out;
  return out;
}
// Robinson projection coefficients; coastline registration is fitted to the source atlas.
const RX = [1,.9986,.9954,.99,.9822,.973,.96,.9427,.9216,.8962,.8679,.835,.7986,.7597,.7186,.6732,.6213,.5722,.5322];
const RY = [0,.062,.124,.186,.248,.31,.372,.434,.4958,.5571,.6176,.6769,.7346,.7903,.8435,.8936,.9394,.9761,1];
export function referenceBiome(lon: number, lat: number): number | null {
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;
  if (lat < -60 || lat > 84) return 7;
  const abs = Math.min(90, Math.abs(lat)) / 5, k = Math.min(17, Math.floor(abs)), f = abs - k;
  const xf = RX[k] * (1 - f) + RX[k + 1] * f, yf = RY[k] * (1 - f) + RY[k + 1] * f;
  lon = ((lon + 180) % 360 + 360) % 360 - 180;
  const x = Math.round(640.36 + 4.1403 * lon * xf), y = Math.round(363.56 - 361.29 * Math.sign(lat) * yf);
  if (x < 0 || y < 0 || x >= REFERENCE_WIDTH || y >= REFERENCE_HEIGHT) return null;
  const id = referenceGrid()[y * REFERENCE_WIDTH + x];
  return id < BIOME_NAMES.length ? id : null;
}
const noise = (x: number, y: number) => {
  const hash = (a: number, b: number) => {
    let n = Math.imul(a,374761393) ^ Math.imul(b,668265263);
    n = Math.imul(n ^ (n >>> 13),1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const a = Math.floor(x), b = Math.floor(y), smooth = (v: number) => v * v * (3 - 2 * v), u = smooth(x - a), v = smooth(y - b);
  return (hash(a,b)*(1-u)+hash(a+1,b)*u)*(1-v)+(hash(a,b+1)*(1-u)+hash(a+1,b+1)*u)*v;
};
/** Only fictional maps and tiny islands missing from the reference need this organic fallback. */
function fallbackBiome(t: Terrain, c: number, latitude?: number): number {
  const x = c % t.w, y = Math.floor(c / t.w), scale = Math.max(1, Math.sqrt(t.w * t.h / 433200));
  const lat = Math.abs(latitude ?? t.rowLat?.[y] ?? 45) + (noise(x/(27*scale),y/(27*scale))-.5)*7;
  const inland = (t.landDist[c] ?? 0) / scale;
  if ((t.mountain?.[c] ?? 0) > 120) return 6;
  if (lat > 78) return 7;
  if (lat >= 65) return 5;
  if (lat >= 55) return 3;
  if (lat >= 35) return inland > 24 + noise(x/(19*scale),y/(19*scale))*8 ? 2 : 0;
  if (lat >= 16) return inland < 4 ? 12 : 4;
  return inland > 20 ? 15 : 1;
}
// Reference atlas cells are ~0.26°, so zoomed-in maps (e.g. the UK) showed blocky single-biome
// areas. Sample with a degree-space domain warp to dissolve the blocks, then add sub-cell patches
// (woodland/grassland mosaic; never relief-invented alpine) whose frequency is in degrees, so every map size gets
// the same real-world detail. Pure and deterministic.
const fbm = (x: number, y: number) => noise(x, y) * .55 + noise(x * 2.07 + 17, y * 2.07 + 5) * .3 + noise(x * 4.3 + 41, y * 4.3 + 9) * .15;
function detailedBiome(t: Terrain, c: number, lon: number, lat: number): number | null {
  const w = .32, f = 1 / .55;
  const wx = (fbm(lon * f, lat * f) - .5) * 2 * w, wy = (fbm(lon * f + 91, lat * f + 33) - .5) * 2 * w;
  let id = referenceBiome(lon + wx, lat + wy) ?? referenceBiome(lon, lat);
  if (id === null || id === 7) return id;
  const patch = fbm(lon * 3.1 + 7, lat * 3.1 + 3), fine = noise(lon * 9 + 2, lat * 9 + 8);
  const mix = patch * .8 + fine * .2;
  switch (id) {
    case 0: return mix > .66 ? 2 : mix < .2 && Math.abs(lat) > 50 ? 3 : 0;
    case 2: return mix < .3 ? 0 : mix > .78 ? 12 : 2;
    case 3: return mix > .72 ? (Math.abs(lat) > 62 ? 5 : 0) : 3;
    case 9: return mix > .7 ? 11 : mix < .22 ? 16 : 9;
    case 1: return mix > .8 ? 15 : 1;
    case 15: return mix < .25 ? 14 : mix > .8 ? 16 : 15;
    case 14: return mix > .75 ? 15 : 14;
    case 12: return mix > .74 ? 13 : mix < .2 ? 2 : 12;
    default: return id;
  }
}
/** One byte per map cell, computed once; neither ownership nor simulation ticks invalidate it. */
export function biomeGrid(t: Terrain): Uint8Array {
  if (t.biome) return t.biome;
  const out = new Uint8Array(t.w * t.h);
  // Mercator longitude depends only on column and latitude only on row.
  const bounds = t.geoBounds;
  const lons = bounds && !t.geoUsa ? Float64Array.from({length:t.w}, (_,x) => invertLocation(x+.5,t.h/2,t.w,t.h,bounds)[0]) : null;
  const lats = bounds && !t.geoUsa ? Float64Array.from({length:t.h}, (_,y) => invertLocation(t.w/2,y+.5,t.w,t.h,bounds)[1]) : null;
  for (let c = 0; c < out.length; c++) {
    if (t.terrain[c] !== 1 || t.bridge?.[c]) continue;
    const x = c % t.w, y = Math.floor(c / t.w);
    const ll = t.geoUsa ? invertUsaLocation(x+.5,y+.5,t.w,t.h) : lons && lats ? [lons[x],lats[y]] : null;
    out[c] = (ll ? detailedBiome(t,c,ll[0],ll[1]) : null) ?? fallbackBiome(t,c,ll?.[1]);
  }
  t.biome = out;
  return out;
}
export function biomeAt(t: Terrain, c: number): number { return biomeGrid(t)[c] ?? 0; }
export function extremeBiome(id: number) { return id === 4 || id === 5 || id === 6 || id === 7 || id === 11 || id === 13; }
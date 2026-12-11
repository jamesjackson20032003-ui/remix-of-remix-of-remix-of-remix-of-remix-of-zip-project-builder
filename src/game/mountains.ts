// Real mountain ranges as geographic spines ([lon, lat] polylines + half-width in degrees),
// rasterized onto land with seeded jagged edges. Pure: no DOM.

export interface MountainRange { name: string; width: number; path: [number, number][] }

export const MOUNTAIN_RANGES: MountainRange[] = [
  { name: "Alps", width: 0.8, path: [[5.6, 44], [6.8, 45.4], [7.8, 46], [9.5, 46.4], [11, 46.8], [12.5, 47], [14, 47.2], [15.8, 47.6]] },
  { name: "Pyrenees", width: 0.35, path: [[-1.8, 43.1], [0, 42.8], [1.5, 42.6], [3, 42.5]] },
  { name: "Apennines", width: 0.4, path: [[8.5, 44.4], [10.5, 44.1], [12.6, 43], [14, 42], [15.5, 40.6], [16.2, 39.2]] },
  { name: "Carpathians", width: 0.6, path: [[17.5, 48.6], [19.5, 49.3], [22, 49], [24, 48], [25.5, 47], [26, 45.6], [24, 45.4], [22.5, 45.2]] },
  { name: "Balkan Mountains", width: 0.4, path: [[19.5, 42.8], [21, 42.3], [23, 42.7], [25, 42.7], [27, 42.7]] },
  { name: "Scandinavian Mountains", width: 0.8, path: [[6.8, 59], [7.8, 61.5], [10.5, 63], [13.5, 65.5], [16.5, 67.8], [19.5, 69]] },
  { name: "Caucasus", width: 0.6, path: [[37.5, 44.5], [41, 43.3], [44.5, 42.6], [47.5, 41.5]] },
  { name: "Urals", width: 0.8, path: [[59, 51], [59, 55], [59.5, 59], [60, 63], [62, 67]] },
  { name: "Atlas", width: 0.7, path: [[-9, 30.5], [-6, 32], [-3, 33.5], [1, 35], [5, 35.6], [8, 35.5]] },
  { name: "Zagros", width: 0.9, path: [[45, 36.5], [47, 34], [49, 32], [51.5, 30], [55, 28]] },
  { name: "Hindu Kush", width: 1, path: [[67.5, 34.8], [71, 36.2], [74, 37]] },
  { name: "Himalayas", width: 1.4, path: [[72, 35.5], [75, 34.5], [78, 32.5], [81, 30], [84, 28.5], [88, 27.8], [91, 27.8], [95, 28.5]] },
  { name: "Tian Shan", width: 1, path: [[70, 41], [76, 41.5], [82, 43], [88, 43.5]] },
  { name: "Altai", width: 0.9, path: [[85.5, 50], [90, 49], [95, 47]] },
  { name: "Japanese Alps", width: 0.45, path: [[136.5, 35.5], [137.6, 36.3], [138.4, 36.4]] },
  { name: "Ethiopian Highlands", width: 1.2, path: [[37, 8], [38.5, 10], [38.5, 12.5], [39.5, 14]] },
  { name: "Great Dividing Range", width: 0.8, path: [[145.5, -16], [147, -21], [150, -27], [150.5, -32], [148.5, -36.5]] },
  { name: "Rocky Mountains", width: 1.6, path: [[-125, 59], [-120, 55], [-116.5, 51], [-113.5, 48], [-110.5, 45], [-108, 42], [-106, 39], [-105.5, 36.5]] },
  { name: "Cascades and Sierra Nevada", width: 0.5, path: [[-121.5, 48.5], [-122, 44], [-121.5, 41], [-119.5, 37.5], [-118.2, 35.5]] },
  { name: "Sierra Madre", width: 1, path: [[-109, 30.5], [-106, 26], [-104, 22], [-101, 19.5]] },
  { name: "Appalachians", width: 0.9, path: [[-66, 46.5], [-70, 44.5], [-73, 43], [-75.5, 41.5], [-78, 40], [-80, 38], [-82, 36.3], [-84, 34.8]] },
  { name: "Andes", width: 1.4, path: [[-72.5, 10.5], [-75, 6.5], [-77, 2.5], [-78.6, -1.5], [-79, -6], [-77, -10], [-74, -14], [-70, -17], [-68.3, -21], [-68.3, -26], [-69.8, -30], [-70.2, -34], [-71, -40], [-72, -46], [-73, -51]] },
  { name: "Drakensberg", width: 0.7, path: [[31, -25], [30, -27.5], [29, -29.5], [27, -31.5], [24, -33]] },
  { name: "Madagascar Highlands", width: 0.6, path: [[49, -13.5], [48, -17], [47, -20], [46.5, -23.5]] },
  { name: "Southern Alps", width: 0.5, path: [[172.5, -41.5], [171, -43.3], [169, -44.8], [167.5, -45.8]] },
  { name: "Barisan Mountains", width: 0.6, path: [[95.5, 5], [98, 2.5], [100.5, -0.5], [102.5, -3], [104.5, -5.5]] },
  { name: "Verkhoyansk Range", width: 1, path: [[127, 72], [129, 68], [133, 65], [137, 63], [142, 62]] },
  { name: "Brooks Range", width: 0.8, path: [[-162, 68.5], [-155, 68.3], [-148, 68.5], [-142, 69]] },
];

function hash(x: number, y: number, seed: number) {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function noise(x: number, y: number, seed: number) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash(xi, yi, seed), b = hash(xi + 1, yi, seed), c = hash(xi, yi + 1, seed), d = hash(xi + 1, yi + 1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** Returns per-cell mountain height (0 = none, 1..255) for land cells. */
export function rasterizeMountains(
  w: number, h: number, land: Uint8Array, project: (lon: number, lat: number) => [number, number], seed = 7,
): Uint8Array {
  const out = new Uint8Array(w * h);
  for (const range of MOUNTAIN_RANGES) {
    const pts = range.path.map(([lon, lat]) => {
      const [x, y] = project(lon, lat);
      const [x2] = project(lon + range.width, lat);
      return { x, y, r: Math.max(1.2, Math.abs(x2 - x)) };
    });
    for (let k = 0; k < pts.length - 1; k++) {
      const a = pts[k], b = pts[k + 1];
      const pad = Math.max(a.r, b.r) * 1.5 + 2;
      const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x) - pad)), x1 = Math.min(w - 1, Math.ceil(Math.max(a.x, b.x) + pad));
      const y0 = Math.max(0, Math.floor(Math.min(a.y, b.y) - pad)), y1 = Math.min(h - 1, Math.ceil(Math.max(a.y, b.y) + pad));
      if (x0 > x1 || y0 > y1) continue;
      const dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy || 1;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const c = y * w + x;
        if (land[c] !== 1) continue;
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / len2));
        const px = a.x + dx * t - x, py = a.y + dy * t - y;
        const r = (a.r + (b.r - a.r) * t) * (0.75 + 0.5 * noise(x / 8, y / 8, seed));
        const d = Math.sqrt(px * px + py * py);
        if (d > r) continue;
        const v = Math.round(60 + 195 * (1 - d / Math.max(1, r)));
        if (v > out[c]) out[c] = v;
      }
    }
  }
  return out;
}

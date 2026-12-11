// Smooth deterministic wobble for historical cut-off lines, so lon/lat thresholds
// read like natural, meandering borders instead of straight raster edges.
const h = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
function vnoise(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export const fbm = (x: number, y: number) => vnoise(x, y) * 0.55 + vnoise(x * 2.3, y * 2.3) * 0.3 + vnoise(x * 5.1, y * 5.1) * 0.15;

/** Returns lon/lat displaced by up to ~amp degrees, for use only in border cut-off tests. */
export function wobble(lon: number, lat: number, amp = 1.3): [number, number] {
  const dx = (fbm(lon * 1.6, lat * 1.6) - 0.5) * 2 * amp;
  const dy = (fbm(lon * 1.6 + 53, lat * 1.6 + 17) - 0.5) * 2 * amp;
  return [lon + dx, lat + dy];
}

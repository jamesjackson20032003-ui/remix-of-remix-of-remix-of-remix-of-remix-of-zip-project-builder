export interface MapBounds { west: number; east: number; south: number; north: number }
const rad = Math.PI / 180;
const mercY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + lat * rad / 2));
export function projectionParameters(w: number, h: number, b: MapBounds) {
  const scale = Math.min(w / ((b.east - b.west) * rad), h / (mercY(b.north) - mercY(b.south)));
  return { scale, center: (b.west + b.east) / 2, ty: h / 2 + scale * (mercY(b.north) + mercY(b.south)) / 2 };
}
/** Matches the rasterizer, including Pacific maps crossing the date line. */
export function projectLocation(lon: number, lat: number, w: number, h: number, b: MapBounds): [number, number] {
  const { scale, center, ty } = projectionParameters(w, h, b);
  const relative = ((lon - center + 540) % 360) - 180;
  return [w / 2 + relative * rad * scale, ty - mercY(lat) * scale];
}

/** Analytical inverse of projectLocation: maps canvas (x, y) back to [lon, lat]. */
export function invertLocation(x: number, y: number, w: number, h: number, b: MapBounds): [number, number] {
  const { scale, center, ty } = projectionParameters(w, h, b);
  const lon = ((((x - w / 2) / (rad * scale) + center) + 540) % 360) - 180;
  const lat = (2 * Math.atan(Math.exp((ty - y) / scale)) - Math.PI / 2) / rad;
  return [lon, lat];
}

/** Analytical inverse of the 3-panel USA inset Mercator layout (mainland, Alaska, Hawaii). */
export function invertUsaLocation(x: number, y: number, w: number, h: number): [number, number] {
  const panels = [
    { x: 0, y: 0, width: w, height: h * 0.78, west: -132, east: -58, south: 8, north: 58 },
    { x: 0, y: h * 0.80, width: w * 0.40, height: h * 0.20, west: -180, east: -128, south: 50, north: 72 },
    { x: w * 0.45, y: h * 0.80, width: w * 0.26, height: h * 0.20, west: -161, east: -154, south: 18, north: 23 },
  ];
  const p = panels.find((q) => x >= q.x && x <= q.x + q.width && y >= q.y && y <= q.y + q.height) ?? panels[0]!;
  const scale = Math.min(p.width / ((p.east - p.west) * rad), p.height / (mercY(p.north) - mercY(p.south)));
  const lon = (p.west + p.east) / 2 + (x - (p.x + p.width / 2)) / (scale * rad);
  const ty = p.y + p.height / 2 + scale * (mercY(p.north) + mercY(p.south)) / 2;
  const lat = (2 * Math.atan(Math.exp((ty - y) / scale)) - Math.PI / 2) / rad;
  return [lon, lat];
}
// Planar membership for regional GeoJSON, independent of ring winding.
export type Position = readonly number[];
type Geometry = { type: string; coordinates: Position[][] | Position[][][] };

export function inRing(lon: number, lat: number, ring: readonly Position[]): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a[1] > lat) !== (b[1] > lat) && lon < (b[0] - a[0]) * (lat - a[1]) / (b[1] - a[1]) + a[0]) hit = !hit;
  }
  return hit;
}

export function boundaryLookup<T>(features: readonly { geometry: Geometry; properties: T }[]) {
  const regions = features.flatMap((f) => {
    const polygons = f.geometry.type === "Polygon" ? [f.geometry.coordinates as Position[][]] : f.geometry.coordinates as Position[][][];
    return polygons.map((rings) => {
      const outer = rings[0];
      const xs = outer.map((p) => p[0]), ys = outer.map((p) => p[1]);
      return { rings, properties: f.properties, west: Math.min(...xs), east: Math.max(...xs), south: Math.min(...ys), north: Math.max(...ys) };
    });
  });
  return (lon: number, lat: number): T | undefined => regions.find((r) => lon >= r.west && lon <= r.east && lat >= r.south && lat <= r.north && inRing(lon, lat, r.rings[0]) && !r.rings.slice(1).some((ring) => inRing(lon, lat, ring)))?.properties;
}
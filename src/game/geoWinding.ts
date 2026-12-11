// d3-geo treats polygon rings as spherical: a ring wound the "wrong" way
// covers the complement of its shape (almost the whole globe). Several
// historical GeoJSON snapshots ship such rings (e.g. Chile in 1938), which
// would paint one country over every other. Rewind any polygon whose
// spherical area exceeds a hemisphere so it covers only its own territory.
import { geoArea } from "d3-geo";

type Ring = number[][];
type Poly = Ring[];
type Geometry = { type: string; coordinates?: unknown; geometries?: Geometry[] };
type Feature = { type: string; geometry: unknown; properties?: Record<string, unknown> | null };

const HEMISPHERE = 2 * Math.PI;

function fixPolygon(poly: Poly): { poly: Poly; fixed: boolean } {
  if (!poly.length) return { poly, fixed: false };
  if (geoArea({ type: "Polygon", coordinates: poly } as never) <= HEMISPHERE) return { poly, fixed: false };
  return { poly: poly.map((ring) => ring.slice().reverse()), fixed: true };
}

function fixGeometry(g: Geometry): { geometry: Geometry; fixed: number } {
  if (g.type === "Polygon") {
    const r = fixPolygon(g.coordinates as Poly);
    return { geometry: r.fixed ? { ...g, coordinates: r.poly } : g, fixed: r.fixed ? 1 : 0 };
  }
  if (g.type === "MultiPolygon") {
    let fixed = 0;
    const coords = (g.coordinates as Poly[]).map((p) => { const r = fixPolygon(p); if (r.fixed) fixed++; return r.poly; });
    return { geometry: fixed ? { ...g, coordinates: coords } : g, fixed };
  }
  if (g.type === "GeometryCollection" && g.geometries) {
    let fixed = 0;
    const geometries = g.geometries.map((c) => { const r = fixGeometry(c); fixed += r.fixed; return r.geometry; });
    return { geometry: fixed ? { ...g, geometries } : g, fixed };
  }
  return { geometry: g, fixed: 0 };
}

/** Returns features with inverted polygons rewound, plus how many polygons were fixed. */
export function normalizeWinding<F extends Feature>(features: readonly F[]): { features: F[]; fixed: number } {
  let fixed = 0;
  const out = features.map((f) => {
    if (!f.geometry) return f;
    const r = fixGeometry(f.geometry as Geometry);
    fixed += r.fixed;
    return r.fixed ? { ...f, geometry: r.geometry } : f;
  });
  return { features: out, fixed };
}

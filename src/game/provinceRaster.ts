import { geoMercator, geoPath, type GeoProjection } from "d3-geo";
import { PHILIPPINE_FEATURES } from "./scenarioExpansion.data";
import { projectionParameters } from "./projection";
import type { MapBounds } from "./projection";
import { resolveLandSeams } from "./europe1939";
import { normalizeWinding } from "./geoWinding";

type Feature = { type: string; geometry: unknown; properties?: Record<string, unknown> | null };

/** Rasterize any feature list; IDs are written across red+green so up to 65,534 features fit. */
export function rasterizeFeatures(rawFeatures: readonly Feature[], w: number, h: number, bounds?: MapBounds, projection?: GeoProjection) {
  // Inverted rings would blanket the globe in one feature's ID.
  const features = normalizeWinding(rawFeatures).features;
  let proj = projection;
  if (!proj) {
    if (!bounds) throw new Error("rasterizeFeatures needs bounds or a projection");
    const { scale, center, ty } = projectionParameters(w, h, bounds);
    proj = geoMercator().center([center, 0]).scale(scale).translate([w / 2, ty]);
  }
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Feature map canvas unavailable");
  const path = geoPath(proj, ctx);
  for (let i = 0; i < features.length; i++) {
    const id = i + 1;
    ctx.beginPath(); path(features[i] as unknown as Parameters<typeof path>[0]);
    ctx.fillStyle = `rgb(${id & 255},${id >> 8},${(id * 73) & 255})`; ctx.fill();
  }
  const pixels = ctx.getImageData(0, 0, w, h).data;
  const land = new Uint8Array(w * h), ownership = new Int16Array(w * h).fill(-1);
  const resolved = new Uint8Array(w * h);
  for (let c = 0; c < land.length; c++) if (pixels[c * 4 + 3] > 128) {
    land[c] = 1;
    const id = pixels[c * 4] + (pixels[c * 4 + 1] << 8);
    // Blended RGB at a shared edge is not a real province ID. Never clamp
    // it into an unrelated province: propagate a neighboring land owner.
    if (id > 0 && id <= features.length && pixels[c * 4 + 2] === ((id * 73) & 255)) {
      ownership[c] = id - 1;
      resolved[c] = 1;
    }
  }
  resolveLandSeams(land, ownership, resolved, w, h);
  return { land, ownership };
}

export function rasterizeProvinces(w: number, h: number, bounds: MapBounds) {
  return rasterizeFeatures(PHILIPPINE_FEATURES as unknown as Feature[], w, h, bounds);
}

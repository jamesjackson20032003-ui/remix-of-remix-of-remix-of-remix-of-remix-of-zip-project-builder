import atlas from "world-atlas/countries-50m.json";
import { feature } from "topojson-client";
import { geoMercator, geoPath } from "d3-geo";
import type { GeometryCollection, Topology } from "topojson-specification";
import { EUROPE_BOUNDS, countryOwner1939 } from "./europe1939.data";
import { projectionParameters } from "./projection";

export interface CountryRaster {
  land: Uint8Array;
  ownership: Int16Array;
}

/** Fill raster-only seams from the nearest resolved country without changing true water. */
export function resolveLandSeams(
  land: Uint8Array,
  ownership: Int16Array,
  resolved: Uint8Array,
  w: number,
  h: number,
) {
  const n = land.length;
  const nb = [-1, -1, -1, -1];
  const neighborsOf = (i: number) => {
    const x = i % w;
    nb[0] = x > 0 ? i - 1 : -1; nb[1] = x < w - 1 ? i + 1 : -1; nb[2] = i >= w ? i - w : -1; nb[3] = i + w < n ? i + w : -1;
    return nb;
  };
  // Frontier passes (like OpenFront's border queues): only unresolved land touching a
  // resolved pixel can change in a pass, so each pass visits just the growing edge
  // instead of rescanning the whole raster up to 2000 times. Results are identical:
  // every candidate votes on the pixels resolved before its pass, ties keep neighbour order.
  const queued = new Uint8Array(n);
  let candidates: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!land[i] || resolved[i]) continue;
    for (const m of neighborsOf(i)) if (m >= 0 && resolved[m]) { candidates.push(i); queued[i] = 1; break; }
  }
  const next: number[] = [];
  const owners = [0, 0, 0, 0], counts = [0, 0, 0, 0];
  for (let pass = 0; pass < 2000 && candidates.length; pass++) {
    next.length = 0;
    for (const i of candidates) {
      queued[i] = 0;
      let kinds = 0;
      for (const m of neighborsOf(i)) {
        if (m < 0 || !resolved[m]) continue;
        const owner = ownership[m];
        let k = 0;
        while (k < kinds && owners[k] !== owner) k++;
        if (k === kinds) { owners[kinds] = owner; counts[kinds++] = 1; } else counts[k]++;
      }
      let winner = -1, best = 0;
      for (let k = 0; k < kinds; k++) if (counts[k] > best) { winner = k; best = counts[k]; }
      if (winner >= 0) next.push(i, owners[winner]);
    }
    if (!next.length) break;
    for (let k = 0; k < next.length; k += 2) {
      const cell = next[k];
      ownership[cell] = next[k + 1];
      resolved[cell] = 1;
    }
    const following: number[] = [];
    for (let k = 0; k < next.length; k += 2) {
      for (const m of neighborsOf(next[k])) {
        if (m >= 0 && land[m] && !resolved[m] && !queued[m]) { queued[m] = 1; following.push(m); }
      }
    }
    candidates = following;
  }
}

export function rasterizeEurope1939(
  w: number,
  h: number,
  ownerOf: (source: string, lon: number, lat: number) => number = countryOwner1939,
  bounds: { west: number; east: number; south: number; north: number } = EUROPE_BOUNDS,
): CountryRaster {
  const topology = atlas as unknown as Topology<{ countries: GeometryCollection<{ name: string }> }>;
  const countries = feature(topology, topology.objects.countries).features;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Map canvas is unavailable");
  const landCanvas = document.createElement("canvas");
  landCanvas.width = w;
  landCanvas.height = h;
  const landCtx = landCanvas.getContext("2d", { willReadFrequently: true });
  if (!landCtx) throw new Error("Map canvas is unavailable");

  const radians = Math.PI / 180;
  const mercY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + lat * radians / 2));
  const { west, east, south, north } = bounds;
  const { scale, center, ty } = projectionParameters(w, h, bounds);
  const projection = geoMercator().rotate([-center, 0]).scale(scale).translate([
    w / 2,
    ty,
  ]).clipExtent([[0, 0], [w, h]]);
  const path = geoPath(projection, ctx);
  const landPath = geoPath(projection, landCtx);
  const colors = new Map<number, string>();
  countries.forEach((country, i) => {
    const id = i + 1;
    const r = id & 255, g = (id * 73) & 255, b = (id * 151) & 255;
    colors.set((r << 16) | (g << 8) | b, country.properties?.name ?? "");
    ctx.beginPath();
    path(country);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fill();
    landCtx.beginPath();
    landPath(country);
    landCtx.fillStyle = "rgb(255,255,255)";
    landCtx.fill();
    // Union strokes seal antialiased borders only; the ownership canvas retains exact borders.
    landCtx.strokeStyle = "rgb(255,255,255)";
    landCtx.lineWidth = 0.6;
    landCtx.stroke();
  });
  const pixels = ctx.getImageData(0, 0, w, h).data;
  const landPixels = landCtx.getImageData(0, 0, w, h).data;
  const land = new Uint8Array(w * h);
  const ownership = new Int16Array(w * h).fill(-1);
  const resolved = new Uint8Array(w * h);
  for (let i = 0; i < land.length; i++) {
    if (landPixels[i * 4 + 3] > 0) land[i] = 1;
    if (pixels[i * 4 + 3] === 0) continue;
    const source = colors.get((pixels[i * 4] << 16) | (pixels[i * 4 + 1] << 8) | pixels[i * 4 + 2]);
    if (!source) continue;
    const coords = projection.invert?.([(i % w) + 0.5, Math.floor(i / w) + 0.5]);
    // The clipped projection still draws country land beyond the nominal latitude
    // window at the top and bottom of the canvas. Keep that land claimable too.
    if (!coords) continue;
    const owner = ownerOf(source, coords[0], coords[1]);
    if (owner === -2) {
      resolved[i] = 1; // explicit non-playable background land
      continue;
    }
    if (owner >= 0) {
      ownership[i] = owner;
      resolved[i] = 1;
    }
  }
  resolveLandSeams(land, ownership, resolved, w, h);
  return { land, ownership };
}
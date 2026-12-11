import atlas from "us-atlas/states-10m.json";
import world from "world-atlas/countries-50m.json";
import { feature } from "topojson-client";
import { geoMercator, geoPath } from "d3-geo";
import type { GeometryCollection, Topology } from "topojson-specification";
import { resolveLandSeams, type CountryRaster } from "./europe1939";
import { stateOwner, usaNeighborOwner } from "./usaStates.data";

function usaPanels(w: number, h: number) {
  return [
    { x: 0, y: 0, width: w, height: h * 0.78, west: -132, east: -58, south: 8, north: 58, inset: "main" },
    { x: 0, y: h * 0.80, width: w * 0.40, height: h * 0.20, west: -180, east: -128, south: 50, north: 72, inset: "Alaska" },
    { x: w * 0.45, y: h * 0.80, width: w * 0.26, height: h * 0.20, west: -161, east: -154, south: 18, north: 23, inset: "Hawaii" },
  ];
}

/** Projects a point through the same panel the rasterizer used (Alaska/Hawaii insets for those states). */
export function projectUsa(w: number, h: number, lon: number, lat: number, region: string): [number, number] {
  const panels = usaPanels(w, h);
  const panel = panels.find((p) => p.inset === region) ?? panels[0];
  const rad = Math.PI / 180;
  const my = (v: number) => Math.log(Math.tan(Math.PI / 4 + v * rad / 2));
  const scale = Math.min(panel.width / ((panel.east - panel.west) * rad), panel.height / (my(panel.north) - my(panel.south)));
  const x = panel.x + panel.width / 2 + scale * (lon - (panel.west + panel.east) / 2) * rad;
  const y = panel.y + panel.height / 2 + scale * (my(panel.north) + my(panel.south)) / 2 - scale * my(lat);
  return [x, y];
}

/** Shared geographic mainland projection aligns state borders with Canada and Mexico. */
export function rasterizeUsaStates(w: number, h: number): CountryRaster {
  const topology = atlas as unknown as Topology<{ states: GeometryCollection<{ name: string }> }>;
  const collection = feature(topology, topology.objects.states);
  collection.features = collection.features.filter((state) => stateOwner(state.properties.name) >= 0);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Map canvas is unavailable");
  const countries = feature(world as unknown as Topology<{ countries: GeometryCollection<{ name: string }> }>,
    (world as unknown as Topology<{ countries: GeometryCollection<{ name: string }> }>).objects.countries).features;
  const colors = new Map<number, number>();
  const panels = usaPanels(w, h);
  for (const panel of panels) {
    const rad = Math.PI / 180;
    const my = (lat: number) => Math.log(Math.tan(Math.PI / 4 + lat * rad / 2));
    const scale = Math.min(panel.width / ((panel.east - panel.west) * rad), panel.height / (my(panel.north) - my(panel.south)));
    const projection = geoMercator().scale(scale).translate([
      panel.x + panel.width / 2 - scale * (panel.west + panel.east) * rad / 2,
      panel.y + panel.height / 2 + scale * (my(panel.north) + my(panel.south)) / 2,
    ]).clipExtent([[panel.x, panel.y], [panel.x + panel.width, panel.y + panel.height]]);
    const path = geoPath(projection, ctx);
    const paint = (shape: Parameters<typeof path>[0], owner: number) => {
      if (owner < 0) return;
      const id = owner + 1;
      const r = id, g = (id * 73) & 255, b = (id * 151) & 255;
      colors.set((r << 16) | (g << 8) | b, owner);
      ctx.beginPath(); path(shape); ctx.fillStyle = `rgb(${r},${g},${b})`; ctx.fill();
    };
    if (panel.inset !== "Hawaii") for (const country of countries) paint(country, usaNeighborOwner(country.properties.name));
    for (const state of collection.features) {
      const name = state.properties.name;
      if (panel.inset === "main" ? name === "Alaska" || name === "Hawaii" : name !== panel.inset) continue;
      paint(state, stateOwner(name));
    }
  }
  const pixels = ctx.getImageData(0, 0, w, h).data;
  const land = new Uint8Array(w * h);
  const ownership = new Int16Array(w * h).fill(-1);
  const resolved = new Uint8Array(w * h);
  for (let i = 0; i < land.length; i++) {
    if (!pixels[i * 4 + 3]) continue;
    land[i] = 1;
    const owner = colors.get((pixels[i * 4] << 16) | (pixels[i * 4 + 1] << 8) | pixels[i * 4 + 2]);
    if (owner === undefined) continue;
    ownership[i] = owner;
    resolved[i] = 1;
  }
  resolveLandSeams(land, ownership, resolved, w, h);
  return { land, ownership };
}
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { arcPoint, GLOBE_IDLE_MS, GLOBE_QUALITY, overlayWindow, globeRasterBounds, globeSphere, patchGeometry } from "./GlobeView";
import { projectLocation } from "@/game/projection";

describe("globe rendering budgets", () => {
  it("caps pixel ratio and overlay texture size in every tier", () => {
    expect(GLOBE_QUALITY.high).toMatchObject({ ratio: 1.5, overlayPx: 1280, overlayMs: 100, orbitMs: 160 });
    expect(GLOBE_QUALITY.medium).toMatchObject({ ratio: 1.25, overlayPx: 1024, overlayMs: 120, orbitMs: 200 });
    expect(GLOBE_QUALITY.low).toMatchObject({ ratio: 1, overlayPx: 768, overlayMs: 160, orbitMs: 250 });
    expect(GLOBE_IDLE_MS).toBe(400);
  });

  it("keeps the camera-following overlay window bounded", () => {
    const win = overlayWindow({ cx: 100, cy: 80, k: 0.5, W: 1280, H: 720, capCells: 5000, w: 1000 });
    expect(win.cw).toBeLessThanOrEqual(1200);
    expect(win.x0).toBeCloseTo(100 - win.cw / 2);
    expect(win.y0).toBeCloseTo(80 - win.ch / 2);
  });
});

describe("globe missile arcs", () => {
  it("keeps antipodal missile paths finite and lifted", () => {
    const a = new THREE.Vector3(0, 0, 1), b = new THREE.Vector3(0, 0, -1), out = new THREE.Vector3();
    arcPoint(a, b, Math.PI, 0.5, out);
    expect(out.length()).toBeCloseTo(1.254); expect(out.z).toBeCloseTo(0);
    arcPoint(a, b, Math.PI, 1, out); expect(out.z).toBeCloseTo(-1.004);
  });
  it("keeps even a short flight above the surface overlay", () => {
    const a = new THREE.Vector3(1, 0, 0);
    const b = new THREE.Vector3(Math.cos(0.02), Math.sin(0.02), 0);
    const out = new THREE.Vector3();
    for (let i = 0; i <= 20; i++) {
      arcPoint(a, b, a.angleTo(b), i / 20, out);
      expect(out.length()).toBeGreaterThan(1.003);
    }
  });
});

describe("globe geography", () => {
  it("maps the same real location as the letterboxed terrain projection", () => {
    const bounds = { west: -20, east: 40, south: 30, north: 72 }, w = 570, h = 760;
    const r = globeRasterBounds(bounds, w, h), [x, y] = projectLocation(2.35, 48.86, w, h, bounds);
    const merc = (lat: number) => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360));
    expect((2.35 - r.west) / (r.east - r.west) * w).toBeCloseTo(x);
    expect((merc(r.north) - merc(48.86)) / (merc(r.north) - merc(r.south)) * h).toBeCloseTo(y);
  });
  it("crops world padding instead of wrapping more than once around the globe", () => {
    const r = globeRasterBounds({ west: -180, east: 180, south: -80, north: 80 }, 1200, 700);
    const g = patchGeometry({ ...r, west: -180, east: 180 }, 1, 16, false, r);
    const uv = g.getAttribute("uv");
    expect(uv.getX(0)).toBeGreaterThan(0); expect(uv.getX(16)).toBeLessThan(1);
    g.dispose();
  });
  it("closes both poles with outward non-degenerate spherical triangles", () => {
    const g = globeSphere(1), positions = g.getAttribute("position"), indices = g.index;
    expect(indices).not.toBeNull(); if (!indices) return;
    let north = 0, south = 0;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), ab = new THREE.Vector3(), ac = new THREE.Vector3();
    for (let i = 0; i < indices.count; i += 3) {
      a.fromBufferAttribute(positions, indices.getX(i)); b.fromBufferAttribute(positions, indices.getX(i + 1)); c.fromBufferAttribute(positions, indices.getX(i + 2));
      if (Math.max(a.y, b.y, c.y) > 0.9999 || Math.min(a.y, b.y, c.y) < -0.9999) {
        expect(ab.subVectors(b, a).cross(ac.subVectors(c, a)).length()).toBeGreaterThan(1e-6);
        if (Math.max(a.y, b.y, c.y) > 0.9999) north++; else south++;
      }
    }
    expect(north).toBe(96); expect(south).toBe(96); g.dispose();
  });
});

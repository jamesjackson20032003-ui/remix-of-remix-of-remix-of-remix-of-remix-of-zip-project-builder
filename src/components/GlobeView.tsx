// Playable 3D presentation of the live map. The globe never owns game rules: taps are handed
// back to Game's normal tap handler, and units/names are drawn by Game's own overlay code.
import { useEffect, useRef, type RefObject } from "react";
import * as THREE from "three";
import type { GameState } from "@/game/state";
import { buildBase, compose, riverPaint, missileSprite, exhaustSprite, type Theme, type View } from "@/game/render";
import { projectionParameters } from "@/game/projection";
import atlas from "world-atlas/countries-50m.json";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";

type Bounds = { west: number; east: number; south: number; north: number };
const merc = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (Math.max(-89.999, Math.min(89.999, lat)) * Math.PI) / 360));
/** Include raster letterboxing: the geographic projection does not stretch bounds to the canvas. */
export function globeRasterBounds(b: Bounds, w: number, h: number): Bounds {
  const { scale, center, ty } = projectionParameters(w, h, b), rad = Math.PI / 180;
  const lat = (y: number) => (2 * Math.atan(Math.exp((ty - y) / scale)) - Math.PI / 2) / rad;
  return { west: center - w / (2 * scale * rad), east: center + w / (2 * scale * rad), north: lat(0), south: lat(h) };
}
/** Three's sphere uses non-degenerate polar fans; rotate to match our lon/lat convention. */
export function globeSphere(radius: number) {
  return new THREE.SphereGeometry(radius, 96, 64).rotateY(-Math.PI / 2);
}

/** Bridge to Game: the globe supplies cells and a drawing surface, Game supplies the rules. */
export interface GlobeApi {
  /** Run the normal map tap at point `p` of view `v` (the view the units were last drawn with). */
  tap(p: { x: number; y: number }, v: View): void;
  /** Cell under the mouse, or -1. */
  hover(cell: number): void;
  /** Draw country names, units and effects for view `v` into `ctx`. */
  draw(ctx: CanvasRenderingContext2D, v: View, dpr: number): void;
  /** Leaving the globe: centre the flat map on the same spot. */
  leave(cx: number, cy: number, scale: number): void;
  /** Repaint the unit layer after an asynchronous flag image finishes loading. */
  invalidate?(): void;
  style(): { mapStyle: Parameters<typeof compose>[5]; layers: Parameters<typeof compose>[7]; tier?: "low" | "medium" | "high" };
}

/** Sphere patch over lon/lat bounds; uv follows the map's Mercator rows. */
export function patchGeometry(b: Bounds, radius: number, seg = 128, linear = false, raster: Bounds = b) {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const mN = merc(raster.north), mS = merc(raster.south);
  for (let j = 0; j <= seg; j++) for (let i = 0; i <= seg; i++) {
    const lon = b.west + ((b.east - b.west) * i) / seg, lat = b.north - ((b.north - b.south) * j) / seg;
    const p = (lat * Math.PI) / 180, l = (lon * Math.PI) / 180;
    pos.push(radius * Math.cos(p) * Math.sin(l), radius * Math.sin(p), radius * Math.cos(p) * Math.cos(l));
    uv.push((lon - raster.west) / (raster.east - raster.west), linear ? 1 - j / seg : 1 - (mN - merc(lat)) / (mN - mS));
  }
  for (let j = 0; j < seg; j++) for (let i = 0; i < seg; i++) {
    const a = j * (seg + 1) + i, c = a + seg + 1;
    idx.push(a, c, a + 1, a + 1, c, c + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** Whole Earth as a plain lon/lat picture: dark sea, blacked-out land that is only scenery. */
export function worldBackdrop(size = 4096) {
  const c = document.createElement("canvas"); c.width = size; c.height = size / 2;
  const g = c.getContext("2d"); if (!g) return c;
  g.fillStyle = "#0d1b2a"; g.fillRect(0, 0, c.width, c.height);
  const topo = atlas as unknown as Topology<{ countries: GeometryCollection }>;
  g.fillStyle = "#07090d"; g.strokeStyle = "#2a3142"; g.lineWidth = 1; g.lineJoin = "round";
  for (const f of feature(topo, topo.objects.countries).features) {
    const geo = f.geometry; if (!geo) continue;
    const polys = geo.type === "Polygon" ? [geo.coordinates] : geo.type === "MultiPolygon" ? geo.coordinates : [];
    g.beginPath();
    for (const poly of polys) for (const ring of poly) {
      ring.forEach((pt, i) => { const x = (((pt[0] ?? 0) + 180) / 360) * c.width, y = ((90 - (pt[1] ?? 0)) / 180) * c.height; if (i) g.lineTo(x, y); else g.moveTo(x, y); });
      g.closePath();
    }
    const antarctica = String(f.id) === "010" || String(f.id) === "10";
    g.fillStyle = antarctica ? "#dce8ec" : "#07090d";
    g.fill("evenodd"); g.stroke();
  }
  // Close the atlas's Antarctic date-line ring and fade longitudinal detail at the actual poles.
  // All longitudes meet in one ice colour: no radial stripes or dark centre hole.
  for (let x = 0; x < c.width; x++) {
    const edge = 82 + 0.6 * Math.sin(x * Math.PI * 8 / c.width) + 0.3 * Math.sin(x * Math.PI * 22 / c.width);
    g.fillStyle = "#dce8ec";
    g.fillRect(x, 0, 1, (90 - edge) / 180 * c.height);
    g.fillRect(x, 172 / 180 * c.height, 1, 8 / 180 * c.height);
  }
  g.strokeStyle = "#c6d9e1"; g.lineWidth = 0.4;
  for (const y of [4, 10, c.height - 5, c.height - 12]) {
    g.beginPath();
    for (let x = 0; x <= c.width; x += 4) { const yy = y + Math.sin(x * Math.PI * 6 / c.width) * 0.7; if (x) g.lineTo(x, yy); else g.moveTo(x, yy); }
    g.stroke();
  }
  return c;
}

/** Fog picture for a regional map (plain lon/lat): clear over the playable area, thickening just past its edge. */
export function fogShroud(b: Bounds, W = 2048) {
  const H = W / 2, c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d")!, im = g.createImageData(W, H), d = im.data;
  const span = Math.min(b.east - b.west, b.north - b.south);
  for (let y = 0, i = 0; y < H; y++) {
    const lat = 90 - ((y + 0.5) / H) * 180, dy = Math.max(b.south - lat, lat - b.north);
    for (let x = 0; x < W; x++, i += 4) {
      const lon = ((x + 0.5) / W) * 360 - 180, dx = Math.max(b.west - lon, lon - b.east);
      // Distance past the edge in map spans; negative inside. Rounded at the corners.
      const out = (dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy)) / span;
      const t = Math.max(0, Math.min(1, (out + 0.06) / 0.07)), a = t * t * (3 - 2 * t);
      const puff = 0.5 + 0.5 * Math.sin(lon * 0.55 + Math.sin(lat * 0.8) * 2.2) * Math.cos(lat * 0.45 + Math.sin(lon * 0.35) * 1.7);
      d[i] = 104 + 10 * puff; d[i + 1] = 116 + 10 * puff; d[i + 2] = 136 + 9 * puff; d[i + 3] = 255 * a * 0.96;
    }
  }
  g.putImageData(im, 0, 0);
  return c;
}

/** Furthest useful zoom-out for a regional map: the whole playable area just fits the screen. */
export function theatreMaxDist(b: Bounds, W: number, H: number, tan: number) {
  const rad = Math.PI / 180, lat = ((b.north + b.south) / 2) * rad;
  // A point `a` radians from the centre sits at the screen edge when dist = cos a + sin a / tan(half view).
  const fit = (a: number, t: number) => { const c = Math.min(1.2, a * 0.55); return Math.cos(c) + Math.sin(c) / t; };
  return Math.max(1.05, Math.min(3.5, fit((b.north - b.south) * rad, tan), fit((b.east - b.west) * rad * Math.cos(lat), (tan * W) / H)));
}

/** Point on a missile's lifted arc between two unit vectors `ang` radians apart, `t` in 0..1. */
export function arcPoint(a: THREE.Vector3, c: THREE.Vector3, ang: number, t: number, out: THREE.Vector3) {
  const lift = Math.max(0.006, Math.min(0.25, ang * 0.35));
  if (ang < 1e-5) out.copy(a).lerp(c, t).normalize();
  else if (Math.PI - ang < 1e-4) {
    // The usual slerp becomes zero/NaN at antipodal midpoints.
    out.set(Math.abs(a.y) < 0.9 ? 0 : 1, Math.abs(a.y) < 0.9 ? 1 : 0, 0).cross(a).normalize();
    out.multiplyScalar(Math.sin(Math.PI * t)).addScaledVector(a, Math.cos(Math.PI * t));
  } else { const s = Math.sin(ang); out.copy(a).multiplyScalar(Math.sin((1 - t) * ang) / s).addScaledVector(c, Math.sin(t * ang) / s).normalize(); }
  return out.multiplyScalar(1.004 + lift * Math.sin(Math.PI * t));
}

/** Globe cost per performance tier: screen sharpness, unit-layer size and redraw gaps (ms). */
export const GLOBE_QUALITY = {
  high: { ratio: 1.5, overlayPx: 1280, overlayMs: 100, orbitMs: 160, paintMs: 250 },
  medium: { ratio: 1.25, overlayPx: 1024, overlayMs: 120, orbitMs: 200, paintMs: 300 },
  low: { ratio: 1, overlayPx: 768, overlayMs: 160, orbitMs: 250, paintMs: 350 },
} as const;
/** Redraw gap of the unit layer when nothing is moving. */
export const GLOBE_IDLE_MS = 400;

/** Cell-space window of the unit layer: wide enough for the screen and for the visible cap of the globe. */
export function overlayWindow(o: { cx: number; cy: number; k: number; W: number; H: number; capCells: number; w: number }) {
  // Never wider than 2.2 screens (the most a curved surface can show), so units and names stay sharp.
  const screen = o.W / o.k, cap = Math.max(o.capCells, (o.capCells * o.W) / o.H) * 1.05;
  const cw = Math.min(o.w * 1.2, 2.2 * screen, Math.max(1.25 * screen, cap));
  const ch = (cw * o.H) / o.W;
  return { x0: o.cx - cw / 2, y0: o.cy - ch / 2, cw, ch };
}

export function GlobeView({ game, mode, theme, bounds, api }: { game: GameState; mode: "globe" | "dome"; theme: Theme; bounds?: Bounds; api: RefObject<GlobeApi | null> }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current; if (!el) return;
    const q = () => GLOBE_QUALITY[api.current?.style().tier ?? "high"];
    // Dense screens hide jagged edges on their own; smoothing them again only costs frames.
    const renderer = new THREE.WebGLRenderer({ antialias: window.devicePixelRatio < 2, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(q().ratio, window.devicePixelRatio));
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(mode === "globe" ? "#05070d" : "#1a1612");
    const FOV = 40, TAN = Math.tan((FOV * Math.PI) / 360);
    const cam = new THREE.PerspectiveCamera(FOV, 1, 0.01, 50);
    scene.add(new THREE.AmbientLight("#ffffff", 1.6));
    const sun = new THREE.DirectionalLight("#fff6e0", 1.4); sun.position.set(2, 3, 4); scene.add(sun);

    // Map pixels: one texel per game cell, never blurred when close, exact game colours (unlit).
    const w = game.t.w, h = game.t.h;
    const canvas = document.createElement("canvas"); canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d")!, img = ctx.createImageData(w, h);
    const base = buildBase(game.t, theme), rivers = riverPaint(game.t);
    const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
    // This canvas is repainted in play: mipmaps would rebuild a whole GPU pyramid every upload.
    tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.anisotropy = 1;
    let styleKey = "", dirty = true; // dirty: something on screen changed, so the scene must be drawn again
    const paint = () => {
      const st = api.current?.style();
      compose(game, base, rivers, img, theme, st?.mapStyle, undefined, st?.layers);
      ctx.putImageData(img, 0, 0); tex.needsUpdate = true; dirty = true;
    };

    // Globe: real position on Earth. Dome: region stretched onto a fixed curved table.
    const real = bounds ? globeRasterBounds(bounds, w, h) : { west: -180, east: 180, south: -80, north: 80 };
    const aspect = w / h, spanY = 50, spanX = Math.min(170, spanY * aspect);
    const raster = mode === "globe" ? real : { west: -spanX / 2, east: spanX / 2, south: -spanY / 2, north: spanY / 2 };
    const midLon = (raster.west + raster.east) / 2;
    const b = { ...raster, west: Math.max(raster.west, midLon - 180), east: Math.min(raster.east, midLon + 180) };
    const map = new THREE.Mesh(patchGeometry(b, 1.002, 128, false, raster), new THREE.MeshBasicMaterial({ map: tex }));
    scene.add(map);
    // A regional map is a theatre: fog hides the rest of the world and the camera stays over the playable area.
    const theatre = mode === "globe" && !!bounds && bounds.east - bounds.west < 200;
    if (theatre) {
      const ft = new THREE.CanvasTexture(fogShroud(b)); ft.colorSpace = THREE.SRGBColorSpace;
      const fog = new THREE.Mesh(globeSphere(1.0026), new THREE.MeshBasicMaterial({ map: ft, transparent: true, depthWrite: false }));
      fog.renderOrder = 1; scene.add(fog);
    }
    if (mode === "globe") {
      // A complete textured sphere closes both polar gaps, even for maps cut off by Mercator.
      const wt = new THREE.CanvasTexture(worldBackdrop(2048)); wt.colorSpace = THREE.SRGBColorSpace;
      wt.wrapS = THREE.RepeatWrapping;
      scene.add(new THREE.Mesh(globeSphere(1), new THREE.MeshBasicMaterial({ map: wt })));
      scene.add(new THREE.Mesh(new THREE.SphereGeometry(1.06, 48, 32), new THREE.MeshBasicMaterial({ color: "#4aa3ff", transparent: true, opacity: 0.08, side: THREE.BackSide, depthWrite: false })));
    }

    // Units, names and effects: Game draws them into a window around the camera, pinned to the surface.
    const oc = document.createElement("canvas"), octx = oc.getContext("2d")!;
    const otex = new THREE.CanvasTexture(oc); otex.colorSpace = THREE.SRGBColorSpace; otex.generateMipmaps = false; otex.minFilter = THREE.LinearFilter;
    const over = new THREE.Mesh(patchGeometry(b, 1.003, 128, false, raster), new THREE.MeshBasicMaterial({ map: otex, transparent: true, depthTest: false, depthWrite: false }));
    over.renderOrder = 2; scene.add(over);
    let oView: View = { scale: 1, ox: 0, oy: 0 }, lastOverlay = 0;

    // Orbit state: yaw/pitch around the region centre, distance zoom.
    const lonSpan = ((raster.east - raster.west) * Math.PI) / 180, mN = merc(raster.north), mS = merc(raster.south);
    const regionDeg = Math.max(b.east - b.west, b.north - b.south);
    let yaw = (((b.west + b.east) / 2) * Math.PI) / 180, pitch = (((b.north + b.south) / 2) * Math.PI) / 180;
    let dist = mode === "globe" ? Math.max(1.25, Math.min(3.2, 1 + regionDeg / 60)) : 1.75;
    let maxD = mode === "globe" ? 6 : 2.6;
    const R = Math.PI / 180;
    const player = game.empires.find(e => e.isPlayer && e.alive)?.id ?? 0;
    const home = game.capital[player] ?? -1;
    if (mode === "globe" && home >= 0 && !game.spectator) {
      // Open on the player's own capital.
      yaw = (raster.west + (((home % w) + 0.5) / w) * (raster.east - raster.west)) * R;
      pitch = 2 * Math.atan(Math.exp(mN - ((((home / w) | 0) + 0.5) / h) * (mN - mS))) - Math.PI / 2;
    }
    let minD = 1.03; // closest zoom: about 64 screen px per map cell, set with the screen size
    const limit = mode === "dome" ? ((spanY / 2) * Math.PI) / 180 : Math.PI / 2 - 0.001;
    const yawMin = mode === "dome" ? (-spanX / 2 * Math.PI) / 180 : -Infinity, yawMax = -yawMin;
    let W = 1, H = 1;

    // Missiles fly above the surface on real arcs; the surface layer keeps their target rings and shadows.
    const MAXM = 48, SEG = 20, TRAIL = 12;
    const mk = (n: number) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setDrawRange(0, 0); return g; };
    const pathG = mk(MAXM * SEG * 2), trailG = mk(MAXM * TRAIL);
    const plume = new THREE.CanvasTexture(exhaustSprite()); plume.colorSpace = THREE.SRGBColorSpace;
    const rocketTex = new THREE.CanvasTexture(missileSprite()); rocketTex.colorSpace = THREE.SRGBColorSpace;
    const heads = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 0.5), new THREE.MeshBasicMaterial({ map: rocketTex, transparent: true, alphaTest: 0.04, depthWrite: false }), MAXM);
    heads.count = 0; heads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const dummy = new THREE.Object3D(), ahead = new THREE.Vector3(), screen = new THREE.Vector3(), screenAhead = new THREE.Vector3();
    const glow = { map: plume, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthTest: true, depthWrite: false, sizeAttenuation: false };
    const flying = [
      new THREE.LineSegments(pathG, new THREE.LineBasicMaterial({ color: "#ff5a3c", transparent: true, opacity: 0.35, depthTest: true, depthWrite: false })),
      new THREE.Points(trailG, new THREE.PointsMaterial({ ...glow, size: 8 })),
      heads,
    ];
    for (const o of flying) { o.frustumCulled = false; o.renderOrder = 3; scene.add(o); }
    const va = new THREE.Vector3(), vb = new THREE.Vector3(), vp = new THREE.Vector3();
    const cellVec = (cell: number, out: THREE.Vector3) => {
      const lon = ((raster.west + (((cell % w) + 0.5) / w) * (raster.east - raster.west)) * Math.PI) / 180;
      const lat = 2 * Math.atan(Math.exp(mN - ((((cell / w) | 0) + 0.5) / h) * (mN - mS))) - Math.PI / 2;
      return out.set(Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon));
    };
    let mTick = game.tick, mAt = performance.now(), tickMs = 200, pathKey = "", lastMissiles = 0;
    const drawMissiles = (now: number) => {
      if (game.tick !== mTick) { tickMs = Math.max(30, Math.min(1000, (now - mAt) / Math.max(1, game.tick - mTick))); mTick = game.tick; mAt = now; }
      const list = (api.current?.style().layers as { missiles?: boolean } | undefined)?.missiles === false ? [] : game.missiles?.inFlight ?? [];
      const n = Math.min(MAXM, list.length), frac = Math.min(1, (now - mAt) / tickMs);
      const newKey = list.slice(0, n).map(m => `${m.id}:${m.from}:${m.target}`).join("|");
      const pathsChanged = newKey !== pathKey; pathKey = newKey;
      const pp = pathG.getAttribute("position") as THREE.BufferAttribute, tp = trailG.getAttribute("position") as THREE.BufferAttribute, tc = trailG.getAttribute("color") as THREE.BufferAttribute;
      let pi = 0, ti = 0;
      for (let m = 0; m < n; m++) {
        const mi = list[m]; if (!mi) continue; cellVec(mi.from, va); cellVec(mi.target, vb);
        const ang = Math.max(1e-4, va.angleTo(vb)), nuke = mi.kind === "nuke";
        const p = Math.max(0, Math.min(1, (game.tick + frac - mi.launchTick) / Math.max(1, mi.impactTick - mi.launchTick)));
        if (pathsChanged) for (let i = 0; i < SEG; i++) { arcPoint(va, vb, ang, i / SEG, vp); pp.setXYZ(pi++, vp.x, vp.y, vp.z); arcPoint(va, vb, ang, (i + 1) / SEG, vp); pp.setXYZ(pi++, vp.x, vp.y, vp.z); }
        for (let i = 1; i <= TRAIL; i++) {
          const t = p - i * 0.022; if (t <= 0) break;
          const k = 1 - i / (TRAIL + 1); arcPoint(va, vb, ang, t, vp);
          tp.setXYZ(ti, vp.x, vp.y, vp.z); tc.setXYZ(ti++, k, k * (nuke ? 0.6 : 0.85), k * (nuke ? 0.25 : 0.75));
        }
        arcPoint(va, vb, ang, p, vp); arcPoint(va, vb, ang, Math.min(1, p + 0.002), ahead);
        screen.copy(vp).project(cam); screenAhead.copy(ahead).project(cam);
        dummy.position.copy(vp); dummy.quaternion.copy(cam.quaternion);
        dummy.rotateZ(Math.atan2((screenAhead.y - screen.y) * H, (screenAhead.x - screen.x) * W));
        const size = Math.max(0.003, vp.distanceTo(cam.position) * 2 * TAN / H * (nuke ? 28 : 20));
        dummy.scale.setScalar(size); dummy.updateMatrix(); heads.setMatrixAt(m, dummy.matrix);
      }
      if (pathsChanged) { pathG.setDrawRange(0, pi); if (pi) { pp.clearUpdateRanges(); pp.addUpdateRange(0, pi * 3); pp.needsUpdate = true; } }
      trailG.setDrawRange(0, ti); heads.count = n;
      if (n) { for (const attr of [tp, tc]) { attr.clearUpdateRanges(); if (ti) attr.addUpdateRange(0, ti * 3); attr.needsUpdate = true; } heads.instanceMatrix.needsUpdate = true; }
    };
    /** Cell under the screen centre and screen px per cell there. */
    const centre = () => ({
      cx: (((yaw * 180) / Math.PI - raster.west) / (raster.east - raster.west)) * w,
      cy: Math.max(0, Math.min(h, ((mN - merc((pitch * 180) / Math.PI)) / (mN - mS)) * h)),
      k: (H / (2 * (dist - 1) * TAN)) * (lonSpan / w) * Math.max(0.03, Math.cos(pitch)),
    });
    const place = () => {
      if (theatre) {
        // The screen edge may pass the map edge only slightly, so fog never fills the view.
        const half = (dist - 1) * TAN * 0.8, cy = (b.north + b.south) / 2 * R, cx = (b.west + b.east) / 2 * R;
        const my = Math.max(0, (b.north - b.south) / 2 * R - half), mx = Math.max(0, (b.east - b.west) / 2 * R - (half * W) / H / Math.max(0.2, Math.cos(pitch)));
        pitch = Math.max(cy - my, Math.min(cy + my, pitch)); yaw = Math.max(cx - mx, Math.min(cx + mx, yaw));
      }
      else { pitch = Math.max(-limit, Math.min(limit, pitch)); yaw = Math.max(yawMin, Math.min(yawMax, yaw)); if (mode === "globe") { const mid = (b.west + b.east) / 2 * R; yaw = mid + ((yaw - mid + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; } }
      cam.position.set(dist * Math.cos(pitch) * Math.sin(yaw), dist * Math.sin(pitch), dist * Math.cos(pitch) * Math.cos(yaw));
      cam.near = Math.max(0.004, (dist - 1) * 0.5); cam.far = dist + 2; cam.updateProjectionMatrix();
      cam.lookAt(0, 0, 0);
    };
    const drawOverlay = () => {
      const a = api.current; if (!a) return;
      const c = centre();
      const capCells = (2 * Math.acos(1 / dist)) / ((lonSpan / w) * Math.max(0.03, Math.cos(pitch)));
      const win = overlayWindow({ ...c, W, H, capCells, w });
      const d = oc.width / (win.cw * c.k);
      oView = { scale: c.k, ox: -win.x0 * c.k, oy: -win.y0 * c.k };
      octx.save(); octx.setTransform(1, 0, 0, 1, 0, 0); octx.clearRect(0, 0, oc.width, oc.height);
      // A clear rim keeps the clamped texture edge transparent outside the window.
      octx.beginPath(); octx.rect(2, 2, oc.width - 4, oc.height - 4); octx.clip();
      a.draw(octx, oView, d);
      octx.restore();
      otex.repeat.set(w / win.cw, h / win.ch); otex.offset.set(-win.x0 / win.cw, 1 - (h - win.y0) / win.ch);
      otex.needsUpdate = true; dirty = true;
    };
    const invalidate = () => { lastOverlay = 0; dirty = true; };
    if (api.current) api.current.invalidate = invalidate;

    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    /** Map position (in cells, fractional) under a pointer, or null off the map. */
    const pick = (e: PointerEvent | MouseEvent) => {
      const r = el.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, cam);
      const hit = ray.intersectObject(map)[0]; if (!hit) return null;
      // Invert the actual sphere point, not linearly interpolated triangle UVs.
      const lon = Math.atan2(hit.point.x, hit.point.z) / R, mid = (b.west + b.east) / 2;
      const relative = ((lon - mid + 540) % 360) - 180;
      const lat = Math.asin(Math.max(-1, Math.min(1, hit.point.y / hit.point.length()))) / R;
      const x = ((mid + relative - raster.west) / (raster.east - raster.west)) * w, y = (mN - merc(lat)) / (mN - mS) * h;
      return x >= 0 && y >= 0 && x < w && y < h ? { x, y } : null;
    };
    const pts = new Map<number, { x: number; y: number }>();
    let pinch = 0, moved = 0;
    const down = (e: PointerEvent) => { el.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 1) moved = 0; pinch = 0; };
    const move = (e: PointerEvent) => {
      const p = pts.get(e.pointerId);
      if (!p) { if (e.pointerType === "mouse") { const c = pick(e); api.current?.hover(c ? Math.floor(c.y) * w + Math.floor(c.x) : -1); } return; }
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (pts.size === 1) {
        moved += Math.abs(dx) + Math.abs(dy);
        // The land under the finger follows it.
        if (moved > 6) { const rad = (2 * (dist - 1) * TAN) / H; yaw -= (dx * rad) / Math.max(0.2, Math.cos(pitch)); pitch += dy * rad; }
      } else if (pts.size === 2) {
        moved = 999;
        const [a, c] = [...pts.values()]; const d = Math.hypot(a!.x - c!.x, a!.y - c!.y);
        if (pinch) dist = Math.max(minD, Math.min(maxD, 1 + (dist - 1) * (pinch / d)));
        pinch = d;
      }
    };
    const up = (e: PointerEvent) => {
      const had = pts.delete(e.pointerId); pinch = 0;
      if (!had || moved > 6 || pts.size > 0 || e.type === "pointercancel") return;
      const c = pick(e); if (!c) return;
      api.current?.tap({ x: c.x * oView.scale + oView.ox, y: c.y * oView.scale + oView.oy }, oView);
      lastOverlay = 0; lastPaint = 0;
    };
    const wheel = (e: WheelEvent) => { e.preventDefault(); dist = Math.max(minD, Math.min(maxD, 1 + (dist - 1) * Math.exp(e.deltaY * 0.001))); };
    el.addEventListener("pointerdown", down); el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
    el.addEventListener("wheel", wheel, { passive: false });

    const size = () => {
      const r = el.getBoundingClientRect(); W = Math.max(1, r.width); H = Math.max(1, r.height);
      renderer.setPixelRatio(Math.min(q().ratio, window.devicePixelRatio)); renderer.setSize(W, H); cam.aspect = W / H; dirty = true;
      minD = 1 + Math.max(0.006, (H * lonSpan) / w / (2 * TAN * 64));
      if (theatre) maxD = Math.max(minD, theatreMaxDist(b, W, H, TAN));
      dist = Math.max(minD, Math.min(maxD, dist));
      const s = Math.min(1.25 * Math.min(q().ratio, window.devicePixelRatio), q().overlayPx / W, q().overlayPx / H);
      oc.width = Math.round(W * s); oc.height = Math.round(H * s); otex.dispose(); lastOverlay = 0;
    };
    size(); window.addEventListener("resize", size);
    const debugWindow = window as Window & { __globe?: { readonly state: GameState; orbit: (lon: number, lat: number, distance?: number) => void } };
    const probe = { get state() { return game; }, orbit(lon: number, lat: number, distance = dist) { yaw = lon * R; pitch = lat * R; dist = Math.max(minD, Math.min(maxD, distance)); dirty = true; } };
    if (import.meta.env.DEV) debugWindow.__globe = probe;
    let raf = 0, lastPaint = 0, lastTick = -1, lastRev = -1, camKey = "", oTick = -1, flew = false, lastTier = api.current?.style().tier;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const st = api.current?.style(), key = st ? `${st.mapStyle}|${JSON.stringify(st.layers)}` : "", ql = q();
      if (st?.tier !== lastTier) { lastTier = st?.tier; size(); }
      const changed = game.tick !== lastTick || game.flow.revision !== lastRev || key !== styleKey;
      if ((changed && now - lastPaint > ql.paintMs) || now - lastPaint > 1500) { lastPaint = now; lastTick = game.tick; lastRev = game.flow.revision; styleKey = key; paint(); }
      place();
      const ck = `${yaw}|${pitch}|${dist}`, turned = ck !== camKey; camKey = ck;
      if (turned) dirty = true;
      // Camera rendering stays smooth while expensive 2D texture uploads use their own cadence.
      if (now - lastOverlay > (turned ? Math.max(400, ql.orbitMs * 2) : game.tick !== oTick ? ql.overlayMs : GLOBE_IDLE_MS)) { lastOverlay = now; oTick = game.tick; drawOverlay(); }
      const inAir = !!game.missiles?.inFlight?.length;
      const flightGap = st?.tier === "low" ? 50 : st?.tier === "medium" ? 33 : 16;
      if ((inAir || flew) && (turned || now - lastMissiles >= flightGap)) { drawMissiles(now); lastMissiles = now; dirty = true; }
      flew = inAir;
      // Nothing changed on screen: skip the frame entirely.
      if (!dirty) return;
      dirty = false;
      renderer.render(scene, cam);
      el.dataset["sceneReady"] = "1";
    };
    raf = requestAnimationFrame(frame);
    return () => {
      const c = centre(); api.current?.hover(-1); api.current?.leave(c.cx, c.cy, c.k);
      cancelAnimationFrame(raf); window.removeEventListener("resize", size);
      el.removeEventListener("pointerdown", down); el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up); el.removeEventListener("wheel", wheel);
      delete el.dataset["sceneReady"];
      if (debugWindow.__globe === probe) delete debugWindow.__globe;
      if (api.current?.invalidate === invalidate) delete api.current.invalidate;
      renderer.dispose(); tex.dispose(); otex.dispose(); plume.dispose(); rocketTex.dispose(); renderer.domElement.remove();
      scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); const material = m.material; for (const mat of Array.isArray(material) ? material : material ? [material] : []) { if (mat instanceof THREE.MeshBasicMaterial && mat.map) mat.map.dispose(); mat.dispose(); } });
    };
  }, [game, mode, theme, bounds, api]);

  return <div ref={host} data-testid="globe" className="absolute inset-0 touch-none" />;
}

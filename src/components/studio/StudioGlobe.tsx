// Three.js editing globe. It draws the same CustomMapData and calls the same studio handlers as StudioCanvas.
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { Maximize, Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { patchGeometry } from "../GlobeView";
import { SEA_CELL, countryAnchors, deleteLandmass, fillRegion } from "@/game/customMap";
import { clipLandLines, landRuns, customStudioBounds } from "@/game/customFeatures";
import { CLICK_TOOLS, paintStudioSegment, type PaintLayer } from "./studioEditing";
import { studioPalette, studioPixel, type Rgb } from "./studioColor";
import type { PlacementTool, StudioSurfaceProps } from "./StudioCanvas";

type Pt = { x: number; y: number };
type Bounds = { west: number; east: number; south: number; north: number };

export function StudioGlobe(p: StudioSurfaceProps) {
  const host = useRef<HTMLDivElement>(null);
  const props = useRef(p); props.current = p;
  const redrawRef = useRef<() => void>(() => undefined);
  const resetRef = useRef<() => void>(() => undefined);
  const zoomRef = useRef<(factor: number) => void>(() => undefined);

  useEffect(() => { redrawRef.current(); }, [p.revision, p.labelsRev, p.selected, p.allied, p.bridgeStart]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let disposed = false, cleanup = () => undefined;
    void customStudioBounds(props.current.map).then((realBounds) => {
      if (disposed) return;
      const map = props.current.map, w = map.w, h = map.h;
      const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
      renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio)); el.appendChild(renderer.domElement);
      const scene = new THREE.Scene(); scene.background = new THREE.Color("#05070d");
      const cam = new THREE.PerspectiveCamera(40, 1, 0.01, 50);
      const canvas = document.createElement("canvas"); canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext("2d")!, image = ctx.createImageData(w, h), buf = new Uint32Array(image.data.buffer);
      const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
      texture.magFilter = THREE.NearestFilter; texture.minFilter = THREE.LinearFilter; texture.generateMipmaps = false;
      const b: Bounds = realBounds ?? { west: -180, east: 180, south: -85, north: 85 };
      const surface = new THREE.Mesh(patchGeometry(b, 1.002, 128, !realBounds), new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide }));
      scene.add(surface);
      const globe = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.MeshBasicMaterial({ color: "#102a43" })); scene.add(globe);
      const atmosphere = new THREE.Mesh(new THREE.SphereGeometry(1.04, 32, 24), new THREE.MeshBasicMaterial({ color: "#6abce8", transparent: true, opacity: 0.1, side: THREE.BackSide, depthWrite: false })); scene.add(atmosphere);

      let colors: Rgb[] = [], groups = new Int16Array(0), dirty = true, raf = 0, paintFrame = 0;
      let anchors = countryAnchors(map);
      const point = (cell: number) => ({ x: cell % w + 0.5, y: Math.floor(cell / w) + 0.5 });
      let landMask = new Path2D();
      let river: [number, number][] = [];
      const rebuildMask = () => { landMask = new Path2D(); for (const [x,y,width] of landRuns(map)) landMask.rect(x,y,width,1); };
      const drawFeatures = () => {
        const q = props.current;
        ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round";
        ctx.strokeStyle = "#f1d49a"; ctx.lineWidth = Math.max(1, w / 700); ctx.setLineDash([3, 2]);
        for (const bridge of map.bridgesCustom ?? []) { const a = point(bridge.a), z = point(bridge.b); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(z.x, z.y); ctx.stroke(); }
        ctx.setLineDash([]); ctx.strokeStyle = "#8fd9ff"; ctx.lineWidth = Math.max(0.7, w / 900);
        ctx.save(); ctx.clip(landMask);
        for (const line of [...(map.rivers ?? []), ...(river.length > 1 ? [{ points: river, fords: [] }] : [])]) {
          if (line.points.length < 2) continue;
          for (const pts of clipLandLines(map, line.points)) { ctx.beginPath(); pts.forEach((v,i)=>i?ctx.lineTo(v[0],v[1]):ctx.moveTo(v[0],v[1]));ctx.stroke(); }
          ctx.fillStyle = "#f7e2a8";
          for (const cell of line.fords) { const a = point(cell); ctx.fillRect(a.x - 1, a.y - 1, 2, 2); }
        }
        ctx.restore();
        for (const [i, a] of anchors.entries()) {
          const c = map.countries[i]; if (!c || a.cell < 0) continue;
          const size = Math.max(3, Math.sqrt(a.count) * 0.2), x = a.cell % w, y = Math.floor(a.cell / w);
          ctx.font = `600 ${size}px sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineWidth = Math.max(1, size * 0.15); ctx.strokeStyle = "rgba(0,0,0,.7)"; ctx.fillStyle = "#fff";
          ctx.strokeText(c.name, x, y); ctx.fillText(c.name, x, y);
        }
        map.countries.forEach((c, i) => {
          if (c.capital === undefined || map.cells[c.capital] !== i) return;
          const a = point(c.capital), r = Math.max(2, w / 350);
          ctx.beginPath(); ctx.arc(a.x, a.y, r, 0, Math.PI * 2); ctx.fillStyle = i === q.selected ? "#fff" : "#1b1b1b"; ctx.fill();
          ctx.beginPath(); ctx.arc(a.x, a.y, r * 0.45, 0, Math.PI * 2); ctx.fillStyle = "#f5c542"; ctx.fill();
        });
        for (const city of map.cities ?? []) if (map.cells[city.cell] >= 0) { const a = point(city.cell), r = Math.max(1.5, w / 500); ctx.fillStyle = "#f4f0df"; ctx.fillRect(a.x - r, a.y - r, r * 2, r * 2); }
        ctx.strokeStyle = "#fff1c7"; ctx.lineWidth = Math.max(1, w / 800);
        for (const fort of map.forts ?? []) if (map.cells[fort.cell] >= 0) { const a = point(fort.cell), r = Math.max(2, w / 450); ctx.beginPath(); ctx.moveTo(a.x - r, a.y - r); ctx.lineTo(a.x + r, a.y + r); ctx.moveTo(a.x + r, a.y - r); ctx.lineTo(a.x - r, a.y + r); ctx.stroke(); }
        for (const site of map.sites ?? []) if (map.cells[site.cell] >= 0) {
          const a = point(site.cell), r = Math.max(2, w / 450); ctx.beginPath(); ctx.arc(a.x, a.y, r, 0, Math.PI * 2); ctx.fillStyle = site.kind === "silo" ? "#ff9d66" : site.kind === "airport" ? "#d7dbe0" : "#9ed8ff"; ctx.fill();
        }
        if (q.bridgeStart !== null) { const a = point(q.bridgeStart), r = Math.max(3, w / 350); ctx.beginPath(); ctx.arc(a.x, a.y, r, 0, Math.PI * 2); ctx.strokeStyle = "#ffe1a1"; ctx.stroke(); }
        ctx.restore();
      };
      const redraw = () => {
        if (paintFrame) { cancelAnimationFrame(paintFrame); paintFrame = 0; }
        const palette = studioPalette(map, !!props.current.allied); colors = palette.colors; groups = palette.groups; anchors = countryAnchors(map);
        for (let i = 0; i < buf.length; i++) buf[i] = studioPixel(map, props.current.ground, i, props.current.selected, colors, groups);
        rebuildMask(); ctx.putImageData(image, 0, 0); drawFeatures(); texture.needsUpdate = true; dirty = true;
      };
      redrawRef.current = redraw;
      const mark = (cell: number) => {
        const cells = [cell, cell % w ? cell - 1 : -1, cell % w < w - 1 ? cell + 1 : -1, cell >= w ? cell - w : -1, cell + w < w * h ? cell + w : -1];
        for (const i of cells) if (i >= 0) buf[i] = studioPixel(map, props.current.ground, i, props.current.selected, colors, groups);
        // Coalesce a whole brush stroke into one canvas upload and texture upload per frame.
        if (!paintFrame) paintFrame = requestAnimationFrame(() => {
          paintFrame = 0; ctx.putImageData(image, 0, 0); drawFeatures(); texture.needsUpdate = true; dirty = true;
        });
      };

      const R = Math.PI / 180, centerLon = (b.west + b.east) / 2, centerLat = (b.north + b.south) / 2;
      let yaw = centerLon * R, pitch = centerLat * R, dist = realBounds ? Math.max(1.3, Math.min(3.4, 1 + Math.max(b.east - b.west, b.north - b.south) / 55)) : 3.2;
      let minD = 1.04, W = 1, H = 1; const maxD = 6;
      const TAN = Math.tan(20 * R);
      const place = () => {
        pitch = Math.max(-1.48, Math.min(1.48, pitch));
        cam.position.set(dist * Math.cos(pitch) * Math.sin(yaw), dist * Math.sin(pitch), dist * Math.cos(pitch) * Math.cos(yaw)); cam.lookAt(0, 0, 0); cam.near = Math.max(0.004, (dist - 1) * 0.5); cam.far = dist + 2; cam.updateProjectionMatrix(); dirty = true;
      };
      zoomRef.current = (factor) => { dist = Math.max(minD, Math.min(maxD, 1 + (dist - 1) * factor)); place(); };
      resetRef.current = () => { yaw = centerLon * R; pitch = centerLat * R; dist = realBounds ? 2 : 3.2; place(); };
      const size = () => {
        const r = el.getBoundingClientRect(); W = Math.max(1, r.width); H = Math.max(1, r.height);
        renderer.setSize(W, H); cam.aspect = W / H;
        minD = 1 + Math.max(0.006, H * ((b.east - b.west) * R) / w / (2 * TAN * 64));
        dist = Math.max(minD, Math.min(maxD, dist)); place();
      };
      const ro = new ResizeObserver(size); ro.observe(el); size();

      const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
      const pick = (e: PointerEvent): Pt | null => {
        const r = el.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
        ray.setFromCamera(ndc, cam); const uv = ray.intersectObject(surface)[0]?.uv; if (!uv) return null;
        const x = uv.x * w, y = (1 - uv.y) * h; return x >= 0 && y >= 0 && x < w && y < h ? { x, y } : null;
      };
      const cellAt = (c: Pt) => Math.floor(c.y) * w + Math.floor(c.x);
      const pointers = new Map<number, { x: number; y: number }>();
      let mode: "orbit" | "paint" | "pinch" = "orbit", moved = 0, pinch = 0, last: Pt = { x: 0, y: 0 };
      let rec = new Map<number, number>(), layer: PaintLayer = "cells";
      const finishPaint = () => {
        const q = props.current;
        if (river.length) { if (river.length > 1) q.onRiver(river); else q.onHint("Drag from the river's source to its mouth"); }
        else if (rec.size) q.onStroke(rec, layer);
        rec = new Map(); river = []; redraw();
      };
      const paintTo = (c: Pt) => {
        const q = props.current;
        if (q.tool === "river") {
          const prev = river[river.length - 1];
          if (!prev || Math.hypot(c.x - prev[0], c.y - prev[1]) >= 0.5) { river.push([c.x, c.y]); mark(cellAt(c)); }
          return;
        }
        const changed = paintStudioSegment(map, { tool: q.tool, selected: q.selected, landJoins: q.landJoins, biome: q.biome, brushSize: q.brushSize }, last, c, rec, mark);
        if (changed) layer = changed; last = c;
      };
      const click = (c: Pt) => {
        const q = props.current, i = cellAt(c), v = map.cells[i];
        if (q.tool === "pan" || q.tool === "pick") { q.onSelect(v >= 0 ? v : null); return; }
        if (q.tool === "capital") { if (v < 0) q.onHint("Place a capital on a country's land"); else q.onCapital(v, i); return; }
        if (["city", "fort", "silo", "sam", "airport", "ford", "bridge", "remove", "island"].includes(q.tool)) { q.onPlace(q.tool as PlacementTool, i); return; }
        const before = new Map<number, number>(), record = (cell: number, value: number) => before.set(cell, value);
        if (q.tool === "fill") {
          if (q.selected === null) { q.onHint("Select or create a country first"); return; }
          if (v === SEA_CELL) { q.onHint("Fill works on land — draw land first"); return; }
          fillRegion(map.cells, w, h, i, q.selected, record);
        } else if (q.tool === "deleteLand") {
          if (v === SEA_CELL) { q.onHint("Tap a landmass to sink it"); return; }
          deleteLandmass(map.cells, w, h, i, record);
        }
        if (before.size) { redraw(); q.onStroke(before, "cells"); }
      };
      const down = (e: PointerEvent) => {
        el.setPointerCapture(e.pointerId); pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pointers.size === 2) { if (mode === "paint") finishPaint(); mode = "pinch"; pinch = 0; moved = 999; return; }
        moved = 0; const q = props.current;
        if (e.button === 0 && !CLICK_TOOLS.has(q.tool)) {
          if (q.tool === "country" && q.selected === null) { q.onHint("Select or create a country to paint"); mode = "orbit"; return; }
          const c = pick(e); if (!c) { mode = "orbit"; return; }
          mode = "paint"; rec = new Map(); river = []; layer = q.tool === "biome" ? "biomes" : ["mountain", "hills", "pass"].includes(q.tool) ? "mountains" : "cells"; last = c; paintTo(c);
        } else mode = "orbit";
      };
      const move = (e: PointerEvent) => {
        const prev = pointers.get(e.pointerId); if (!prev) return;
        const dx = e.clientX - prev.x, dy = e.clientY - prev.y; pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved += Math.abs(dx) + Math.abs(dy);
        if (mode === "pinch" && pointers.size === 2) {
          const [a, c] = [...pointers.values()], d = Math.hypot(a!.x - c!.x, a!.y - c!.y);
          if (pinch) dist = Math.max(minD, Math.min(maxD, 1 + (dist - 1) * pinch / d)); pinch = d; place();
        } else if (mode === "paint") { const c = pick(e); if (c) paintTo(c); }
        else if (pointers.size === 1 && moved > 4) { const rad = 2 * (dist - 1) * TAN / H; yaw -= dx * rad / Math.max(0.2, Math.cos(pitch)); pitch += dy * rad; place(); }
      };
      const up = (e: PointerEvent) => {
        const had = pointers.delete(e.pointerId); if (!had) return;
        if (mode === "pinch") { if (!pointers.size) mode = "orbit"; pinch = 0; return; }
        if (pointers.size) return;
        if (mode === "paint") finishPaint();
        else if (moved <= 6 && e.button === 0 && e.type !== "pointercancel") { const c = pick(e); if (c) click(c); }
      };
      const wheel = (e: WheelEvent) => { e.preventDefault(); zoomRef.current(Math.exp(e.deltaY * 0.001)); };
      el.addEventListener("pointerdown", down); el.addEventListener("pointermove", move); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up); el.addEventListener("wheel", wheel, { passive: false });
      redraw(); place();
      const frame = () => { raf = requestAnimationFrame(frame); if (!dirty) return; dirty = false; renderer.render(scene, cam); el.dataset["sceneReady"] = "1"; };
      raf = requestAnimationFrame(frame);
      cleanup = () => {
        cancelAnimationFrame(raf); if (paintFrame) cancelAnimationFrame(paintFrame); ro.disconnect(); delete el.dataset["sceneReady"];
        el.removeEventListener("pointerdown", down); el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up); el.removeEventListener("wheel", wheel);
        renderer.dispose(); texture.dispose(); scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose?.(); }); renderer.domElement.remove();
      };
    }).catch(() => { if (!disposed) props.current.onHint("The globe could not be loaded; the flat editor still works"); });
    return () => { disposed = true; cleanup(); redrawRef.current = () => undefined; };
  }, [p.map, p.ground]);

  return <div className="relative h-full w-full overflow-hidden bg-background">
    <div ref={host} className="absolute inset-0 touch-none" aria-label="Editable 3D globe" />
    <div className="hud-panel absolute bottom-2 right-2 flex flex-col p-0.5" onPointerDown={(e) => e.stopPropagation()}>
      <Button size="icon" variant="ghost" className="size-9" aria-label="Zoom globe in" onClick={() => zoomRef.current(1 / 1.4)}><Plus /></Button>
      <Button size="icon" variant="ghost" className="size-9" aria-label="Zoom globe out" onClick={() => zoomRef.current(1.4)}><Minus /></Button>
      <Button size="icon" variant="ghost" className="size-9" aria-label="Reset globe view" onClick={() => resetRef.current()}><Maximize /></Button>
    </div>
  </div>;
}

import { LAND } from "@/game/terrain";
// First-person walk mode: a lean 3D view of the land around one map spot.
// Rules (height, biomes, crowd size) come from the pure sampler in src/game/walkWorld.ts.
import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { ArrowDown, ArrowUp, Map, MapPin, Plane, PlaneLanding, X, ZoomIn, ZoomOut, PanelRightOpen, PanelRightClose, Footprints, Gauge, MoveUp, Volume2, VolumeX } from "lucide-react";
import type { GameState } from "@/game/state";
import type { Terrain } from "@/game/terrain";
import { buildingStyle, BUILDING_CAPS, BUILDING_RANGES, TREE_CAPS, TREE_RANGES, CELL_M, EYE, LOT, SPEEDS, SWIM_Y, TREE_GRID, WATER_Y, WALK_FAR, HORIZON_START, HORIZON_END, WalkSampler, groundAxis, groundSurface, hash2, viewStep } from "@/game/walkWorld";
import { Button } from "@/components/ui/button";
import { WalkMinimap, walkMapImage } from "./WalkMinimap";
import { createWalkDetails } from "./WalkDetails";
import { walkDamage, localWarMarkers } from "@/game/walkLife";

const N = 96, STEP = 4;
const WALK = 4.5, SPRINT = 11, JUMP = 5.5, GRAVITY = 15, FLY = 30, MAX_ALT = 3000, FOV = 75;
const MAX_TREES = 1200, MAX_BUILDINGS = BUILDING_CAPS[0], MAX_PEOPLE = 70, TREE_RANGE = TREE_RANGES[0];
const MAX_TRUNKS = 2400;
const SKY = new THREE.Color("#cddbe4");

interface Input { fwd: number; strafe: number; yaw: number; pitch: number; sprint: boolean; jump: boolean; fly: boolean; up: number; mult: number; fov: number; sound: boolean; warp: { x: number; z: number } | null }
interface Pos { x: number; z: number; alt: number }

function createRig(world: WalkSampler, start: { x: number; z: number }, pos: Pos) {
  const group = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(v: T) => { disposables.push(v); return v; };
  const fill = new THREE.HemisphereLight(0xd6e8ff, 0x6b5a3c, 1.2); group.add(fill);
  const sun = new THREE.DirectionalLight(0xffe0b0, 1.7);
  sun.position.set(-0.6, 0.55, 0.4);
  group.add(sun);
  // Atmospheric sky dome: horizon haze, deep zenith and a soft sun glow, always centred on the camera.
  const skyMat = keep(new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false,
    uniforms: { uSun: { value: sun.position.clone().normalize() } },
    vertexShader: "varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + position, 1.0); }",
    fragmentShader: `uniform vec3 uSun; varying vec3 vDir;
      void main(){ vec3 d = normalize(vDir); float h = clamp(d.y, -0.2, 1.0);
        vec3 col = mix(vec3(0.80,0.86,0.90), vec3(0.24,0.47,0.80), pow(max(h,0.0), 0.5));
        col = mix(col, vec3(0.72,0.76,0.78), smoothstep(0.0,-0.2,h));
        float s = max(dot(d, normalize(uSun)), 0.0);
        col += vec3(1.0,0.85,0.6) * (pow(s, 8.0) * 0.25 + pow(s, 900.0) * 2.0);
        gl_FragColor = vec4(col, 1.0);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
  }));
  const sky = new THREE.Mesh(keep(new THREE.SphereGeometry(5000, 32, 16)), skyMat);
  sky.frustumCulled = false; sky.renderOrder = -1;
  group.add(sky);

  // Shared vertices from the detailed centre to the horizon: no gaps or stacked surfaces.
  const side = N + 49, count = side * side;
  const vp = new Float32Array(count * 3), vc = new Float32Array(count * 3), heights = new Float32Array(count);
  const idx = new Uint32Array((side - 1) ** 2 * 6);
  let xs: number[] = [], zs: number[] = [];
  for (let j = 0, k = 0; j < side - 1; j++) for (let i = 0; i < side - 1; i++) {
    const a = j * side + i, b = a + 1, c = a + side, d = c + 1;
    idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d;
  }
  const geo = keep(new THREE.BufferGeometry());
  geo.setAttribute("position", new THREE.BufferAttribute(vp, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(vc, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  const mask = new Uint8Array(world.w * world.h);
  for (let i = 0; i < mask.length; i++) mask[i] = world.t.terrain[i] === LAND ? 255 : 0;
  const landTex = keep(new THREE.DataTexture(mask, world.w, world.h, THREE.RedFormat));
  landTex.magFilter = landTex.minFilter = THREE.LinearFilter; landTex.needsUpdate = true;
  const waterTime = { value: 0 };
  const groundMat = keep(new THREE.MeshLambertMaterial({ vertexColors: true }));
  // Coastlines are resolved per screen pixel from the land grid, so they stay crisp at any distance or mesh detail.
  groundMat.onBeforeCompile = (sh) => {
    sh.uniforms["uLand"] = { value: landTex };
    sh.uniforms["uTime"] = waterTime;
    sh.uniforms["uSize"] = { value: new THREE.Vector2(world.w * CELL_M, world.h * CELL_M) };
    sh.vertexShader = "varying vec2 vXZ; varying float vSlope;\n" + sh.vertexShader.replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\nvSlope = abs(objectNormal.y);").replace("#include <begin_vertex>", "#include <begin_vertex>\nvXZ = (modelMatrix * vec4(transformed, 1.0)).xz;");
    sh.fragmentShader = "uniform sampler2D uLand; uniform vec2 uSize; uniform float uTime; varying vec2 vXZ; varying float vSlope;\n" + sh.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
      float m = texture2D(uLand, vXZ / uSize).r;
      float w = max(fwidth(m), 1e-4);
      float land = smoothstep(0.5 - w, 0.5 + w, m);
      float rim = 1.0 - smoothstep(0.0, 3.0 * w + 0.04, abs(m - 0.5));
      // Rippled, depth-tinted water with sun glints that shimmer as you move.
      float rip = sin(vXZ.x * 0.21 + uTime * 0.6 + sin(vXZ.y * 0.13) * 2.0) * sin(vXZ.y * 0.17 - uTime * 0.4 + sin(vXZ.x * 0.09) * 2.0);
      float deep = smoothstep(0.0, 0.5, 0.5 - m);
      vec3 sea = mix(vec3(0.20, 0.52, 0.66), vec3(0.08, 0.27, 0.45), deep) * (0.93 + 0.07 * rip);
      sea += vec3(0.9, 0.85, 0.7) * pow(max(rip, 0.0), 24.0) * 0.35;
      float grain = fract(sin(dot(floor(vXZ * 4.0), vec2(12.9898,78.233))) * 43758.5453);
      float furrow = sin(vXZ.x * 2.5 + sin(vXZ.y * 0.013) * 3.0);
      diffuseColor.rgb *= 0.94 + grain * 0.12 + furrow * 0.018;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.37,0.36,0.34) * (0.9 + grain * 0.2), 1.0 - smoothstep(0.68,0.82,vSlope));
      diffuseColor.rgb = mix(sea, mix(diffuseColor.rgb, vec3(0.86, 0.8, 0.62), rim * 0.8), land);`);
  };
  const ground = new THREE.Mesh(geo, groundMat);
  ground.frustumCulled = false;
  // Land and flat water share one surface: no competing depths or grazing-angle bias.
  group.add(ground);
  const details = createWalkDetails(world, group, (x, z) => groundSurface(x, z, xs, zs, heights));

  const inst = (g: THREE.BufferGeometry, color: number | null, max: number) => {
    const m = new THREE.InstancedMesh(keep(g), keep(new THREE.MeshLambertMaterial({ color: color ?? 0xffffff, flatShading: true })), max);
    m.count = 0; m.frustumCulled = false;
    group.add(m);
    return m;
  };
  const crowns = [
    inst(new THREE.IcosahedronGeometry(2.3, 1).translate(0, 5.2, 0), 0x3f7a2e, MAX_TREES),
    inst(new THREE.ConeGeometry(1.9, 6.5, 7).translate(0, 5.2, 0), 0x24523a, MAX_TREES),
    inst(new THREE.SphereGeometry(2.8, 7, 4).scale(1, 0.3, 1).translate(0, 7.2, 0), 0x4c8a34, MAX_TREES),
    inst(new THREE.IcosahedronGeometry(0.8, 0).translate(0, 0.5, 0), 0x7c8450, MAX_TREES),
  ];
  const TRUNK_K = [1, 0.5, 1.75, 0];
  const trunks = inst(new THREE.CylinderGeometry(0.22, 0.32, 4, 6).translate(0, 2, 0), 0x6b4a2f, MAX_TRUNKS);
  const buildingGroups = BUILDING_CAPS.map((cap) => inst(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), null, cap));
  const roofs = inst(new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0), null, MAX_BUILDINGS);
  const windows = inst(new THREE.BoxGeometry(1, 1, 1), 0x384b58, MAX_BUILDINGS * 4);
  (windows.material as THREE.MeshLambertMaterial).emissive.setHex(0x735333);
  const distantTrees = [inst(new THREE.IcosahedronGeometry(1, 0).translate(0, 0.5, 0), 0x3f7a2e, TREE_CAPS[0]), inst(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), 0x3f7a2e, TREE_CAPS[1])];
  const tint = new THREE.Color();
  const WALLS = [0xd9cfc0];

  const dummy = new THREE.Object3D();
  const put = (m: THREE.InstancedMesh, i: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0) => {
    dummy.position.set(x, y, z); dummy.scale.set(sx, sy, sz); dummy.rotation.set(0, ry, 0); dummy.updateMatrix();
    m.setMatrixAt(i, dummy.matrix);
  };

  let cx = NaN, cz = NaN, grid = STEP, since = 1;
  // `st` is metres per ground vertex: coarser steps show a wider patch when flying high or moving fast.
  const rebuild = (x: number, z: number, st: number) => {
    grid = st; since = 0;
    const half = (N * st) / 2;
    cx = Math.round(x / st) * st; cz = Math.round(z / st) * st;
    world.focus(cx, cz, Math.max(half + 300, BUILDING_RANGES[2] + 300));
    xs = groundAxis(cx, st); zs = groundAxis(cz, st);
    for (let j = 0, o = 0; j < side; j++) for (let i = 0; i < side; i++, o += 3) {
      const wx = xs[i] ?? cx, wz = zs[j] ?? cz, h = world.height(wx, wz);
      const surface = world.surfaceHeight(wx, wz);
      heights[j * side + i] = surface;
      vp[o] = wx; vp[o + 1] = surface; vp[o + 2] = wz;
      world.groundColor(wx, wz, h, vc, o);
    }
    geo.attributes["position"].needsUpdate = true;
    geo.attributes["color"].needsUpdate = true;
    geo.computeVertexNormals();

    const n = [0, 0, 0, 0];
    let nt = 0;
    // Fixed world grids keep individual trees anchored; sparse outer sampling avoids a 7 km sweep.
    const nearbyTrees = [];
    for (const [min, range, stride] of [[0, 200, TREE_GRID], [200, TREE_RANGE, TREE_GRID * 3]]) {
      const minX = Math.floor((cx - range) / stride) * stride, minZ = Math.floor((cz - range) / stride) * stride;
      for (let wz = minZ; wz <= cz + range; wz += stride) for (let wx = minX; wx <= cx + range; wx += stride) {
        const t = world.tree(Math.floor(wx / TREE_GRID), Math.floor(wz / TREE_GRID));
        if (!t) continue;
        const distance = Math.hypot(t.x - cx, t.z - cz);
        if (distance <= min || distance > range) continue;
        nearbyTrees.push({ t, distance });
      }
    }
    nearbyTrees.sort((a, b) => a.distance - b.distance);
    const blocks = world.buildingBlocks(cx, cz, BUILDING_CAPS);
    details.rebuild(x, z, blocks, nearbyTrees.map((v) => v.t));
    for (const { t } of nearbyTrees) {
      if (n[t.kind] >= MAX_TREES) continue;
      const surface = groundSurface(t.x, t.z, xs, zs, heights);
      if (surface <= WATER_Y) continue;
      const ry = hash2(Math.floor(t.x / TREE_GRID), Math.floor(t.z / TREE_GRID), 20) * 6.28;
      if (details.replacesTree(t.x, t.z)) continue;
      put(crowns[t.kind], n[t.kind]++, t.x, surface - 0.2, t.z, t.scale, t.scale, t.scale, ry);
      if (TRUNK_K[t.kind] > 0 && nt < MAX_TRUNKS) put(trunks, nt++, t.x, surface - 0.5, t.z, t.scale, t.scale * TRUNK_K[t.kind] + 0.075, t.scale);
    }
    crowns.forEach((m, k) => { m.count = n[k]; m.instanceMatrix.needsUpdate = true; });
    trunks.count = nt; trunks.instanceMatrix.needsUpdate = true;

    const treeCounts = [0, 0];
    for (let tier = 0; tier < 2; tier++) {
      const stride = tier === 0 ? 180 : 350, range = tier === 0 ? TREE_RANGES[1] : TREE_RANGES[2], min = tier === 0 ? TREE_RANGE : TREE_RANGES[1];
      const mesh = distantTrees[tier];
      if (!mesh) continue;
      const minX = Math.floor((cx - range) / stride) * stride, minZ = Math.floor((cz - range) / stride) * stride;
      for (let wz = minZ; wz <= cz + range; wz += stride) for (let wx = minX; wx <= cx + range; wx += stride) {
        const dist = Math.hypot(wx - cx, wz - cz);
        if (dist <= min || dist > range || treeCounts[tier] >= (TREE_CAPS[tier] ?? 0)) continue;
        const t = world.tree(Math.floor(wx / TREE_GRID), Math.floor(wz / TREE_GRID));
        if (!t) continue;
        const surface = groundSurface(t.x, t.z, xs, zs, heights);
        if (surface <= WATER_Y) continue;
        put(mesh, treeCounts[tier]++, t.x, surface - 0.15, t.z, stride * 0.55, 9 * t.scale, stride * 0.55);
      }
      mesh.count = treeCounts[tier]; mesh.instanceMatrix.needsUpdate = true;
    }
    const counts = [0, 0, 0]; let nr = 0, nw = 0;
    for (const b of blocks) {
      const mesh = buildingGroups[b.tier];
      if (!mesh) continue;
      const ix = Math.floor(b.x / LOT), iz = Math.floor(b.z / LOT);
      const foundation: number[] = [];
      for (const dx of [-b.width / 2, 0, b.width / 2]) for (const dz of [-b.width / 2, 0, b.width / 2])
        foundation.push(groundSurface(b.x + dx, b.z + dz, xs, zs, heights));
      const y = Math.min(...foundation) - 0.15, top = Math.max(...foundation) + b.height;
      const damage = walkDamage(world.s, world.cellAt(b.x, b.z));
      if (details.replacesBuilding(b.x, b.z)) continue;
      const index = counts[b.tier]++;
      const style = buildingStyle(world.biomeAt(b.x, b.z));
      mesh.setColorAt(index, tint.setHex(style.walls[Math.floor(hash2(ix, iz, 21) * style.walls.length)] ?? WALLS[0]));
      put(mesh, index, b.x, y, b.z, b.width, (top - y) * (1 - damage * 0.65) + (b.tier > 0 && b.height < 15 ? 3 : 0), b.width);
      if (b.tier === 0 && !damage) {
        if (b.height < 15) roofs.setColorAt(nr, tint.setHex(style.roof)), put(roofs, nr++, b.x, top, b.z, b.width * 0.8, 3, b.width * 0.8);
        for (const side of [-1, 1]) {
          put(windows, nw++, b.x, y + b.height * 0.55, b.z + side * (b.width / 2 + 0.02), b.width * 0.65, 1.2, 0.04);
          put(windows, nw++, b.x + side * (b.width / 2 + 0.02), y + b.height * 0.55, b.z, 0.04, 1.2, b.width * 0.65);
        }
      }
    }
    buildingGroups.forEach((mesh, tier) => { mesh.count = counts[tier]; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; });
    roofs.count = nr; windows.count = nw; if (roofs.instanceColor) roofs.instanceColor.needsUpdate = true; roofs.instanceMatrix.needsUpdate = windows.instanceMatrix.needsUpdate = true;
  };

  const maxX = world.w * CELL_M - 1, maxZ = world.h * CELL_M - 1;
  let clock = 0;
  let x = start.x, z = start.z, y = 0, vy = 0, grounded = true, bobT = 0, flying = false;
  rebuild(x, z, STEP);
  y = world.footing(x, z);

  const step = (dt: number, camera: THREE.PerspectiveCamera, input: Input) => {
    clock += dt; since += dt; waterTime.value = clock;
    const daylight = 0.5 + 0.5 * Math.cos(world.s.tick / 200);
    sun.intensity = 0.55 + daylight * 1.15; fill.intensity = 0.65 + daylight * 0.55;
    (windows.material as THREE.MeshLambertMaterial).emissiveIntensity = (1 - daylight) * 0.8;
    if (input.warp) {
      const p = world.freeSpot(input.warp.x, input.warp.z);
      input.warp = null; input.fly = flying = false;
      x = p.x; z = p.z; rebuild(x, z, STEP);
      y = world.footing(x, z); vy = 0; grounded = true;
    }
    const floor0 = world.footing(x, z);
    if (input.fly && !flying) { flying = true; grounded = false; vy = 0; y = Math.max(y, floor0 + 3); }
    if (!input.fly && flying) { flying = false; const p = world.freeSpot(x, z); x = p.x; z = p.z; }
    const sin = Math.sin(input.yaw), cos = Math.cos(input.yaw);
    const len = Math.hypot(input.fwd, input.strafe), k = len > 1 ? 1 / len : 1, f = input.fwd * k, sd = input.strafe * k;
    if (flying) {
      // Flight follows the view direction and speeds up with height so continents stay crossable.
      const sp = Math.min(2500, FLY * input.mult * (input.sprint ? 2 : 1) * (1 + (y - floor0) / 300)) * dt, cp = Math.cos(input.pitch);
      x = Math.min(maxX, Math.max(1, x + (-sin * f * cp + cos * sd) * sp));
      z = Math.min(maxZ, Math.max(1, z + (-cos * f * cp - sin * sd) * sp));
      y = Math.min(MAX_ALT, Math.max(world.footing(x, z) + 1, y + (Math.sin(input.pitch) * f + input.up * 0.7) * sp));
    } else {
      const wet = floor0 <= SWIM_Y + 0.5;
      const sp = (input.sprint ? SPRINT : WALK) * input.mult * (wet ? 0.6 : 1) * dt;
      const dx = (-sin * f + cos * sd) * sp, dz = (-cos * f - sin * sd) * sp;
      if (dx && world.canTraverse(x + dx, z)) x = Math.min(maxX, Math.max(1, x + dx));
      if (dz && world.canTraverse(x, z + dz)) z = Math.min(maxZ, Math.max(1, z + dz));
      const floor = world.footing(x, z);
      if (grounded) {
        y = floor;
        if (input.jump) { vy = JUMP; grounded = false; }
      } else {
        vy -= GRAVITY * dt;
        if (y - floor > 6) vy = Math.min(vy, -(y - floor) * 2.5); // quick touchdown from flight
        y += vy * dt;
        if (y <= floor) { y = floor; vy = 0; grounded = true; }
      }
      if (len > 0.05 && grounded) bobT += dt * (input.sprint ? 14 : 9);
    }
    input.jump = false;
    const alt = y - world.footing(x, z), metric = alt;
    const up = viewStep(metric), down = viewStep(metric * 1.3), want = up > grid ? up : down < grid ? down : grid;
    const off = Math.max(Math.abs(x - cx), Math.abs(z - cz));
    if (details.needsRebuild || off > grid * 40 || ((want !== grid || off > grid * 12) && since > 0.25)) rebuild(x, z, want);
    camera.near = alt > 40 ? 1 : 0.5; camera.far = WALK_FAR;
    camera.fov += (input.fov - camera.fov) * (1 - Math.exp(-10 * dt));
    camera.updateProjectionMatrix();
    camera.position.set(x, y + EYE + (flying ? 0 : Math.sin(bobT) * 0.05), z);
    camera.rotation.set(input.pitch, input.yaw, 0, "YXZ");
    details.audio(input.sound);
    details.step(dt, x, z, alt, len > 0.05);
    pos.x = x; pos.z = z; pos.alt = alt;
  };
  return { group, step, get ready() { return details.ready; }, get metrics() { return details.metrics; }, dispose: () => { details.dispose(); disposables.forEach((d) => d.dispose()); } };
}

function Scene({ world, start, input, pos, onReady }: { world: WalkSampler; start: { x: number; z: number }; input: React.RefObject<Input>; pos: Pos; onReady: () => void }) {
  const scene = useThree((s) => s.scene);
  const rig = useMemo(() => createRig(world, start, pos), [world, start, pos]);
  const ready = useRef(false);
  useEffect(() => {
    scene.background = SKY;
    // Only the last horizon kilometres blend; all scenery through 7 km stays clear.
    scene.fog = new THREE.Fog(SKY, HORIZON_START, HORIZON_END);
    const faces = Array.from({ length: 6 }, (_, i) => {
      const c = document.createElement('canvas'); c.width = c.height = 32;
      const ctx = c.getContext('2d'); if (ctx) { ctx.fillStyle = i === 2 ? '#d6e8ff' : i === 3 ? '#81775e' : '#b8c5ce'; ctx.fillRect(0, 0, 32, 32); }
      return c;
    });
    const environment = new THREE.CubeTexture(faces); environment.colorSpace = THREE.SRGBColorSpace; environment.needsUpdate = true;
    scene.environment = environment;
    scene.add(rig.group);
    return () => { scene.remove(rig.group); scene.fog = null; scene.environment = null; environment.dispose(); rig.dispose(); };
  }, [scene, rig]);
  useFrame((state, delta) => {
    rig.step(Math.max(0.001, Math.min(delta, 0.05)), state.camera as THREE.PerspectiveCamera, input.current);
    if (!ready.current && rig.ready) { ready.current = true; onReady(); }
  });
  return null;
}

// Overview of the whole world: tap anywhere to land there.
function LandingMap({ game, terrain, pos, onPick, onClose }: { game: GameState; terrain: Terrain; pos: Pos; onPick: (cx: number, cy: number) => void; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    const c = canvas.current, ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    ctx.drawImage(walkMapImage(game, terrain), 0, 0);
  }, [game, terrain]);
  const btn = "px-3";
  return (
    <div className="absolute inset-0 z-10 flex flex-col gap-2 bg-background/95 p-3">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">Tap the map to choose where to land</div>
        <Button variant="secondary" className={btn} onClick={() => setZoom((v) => Math.max(1, v / 2))} aria-label="Zoom map out">−</Button>
        <Button variant="secondary" className={btn} onClick={() => setZoom((v) => Math.min(8, v * 2))} aria-label="Zoom map in">+</Button>
        <Button variant="secondary" className={btn} onClick={onClose}>Stay here</Button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto rounded-md bg-muted/80">
        <div className="relative" style={{ width: `${zoom * 100}%` }}>
          <canvas ref={canvas} width={terrain.w} height={terrain.h} className="block h-auto w-full cursor-crosshair" style={{ imageRendering: "pixelated" }}
            onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); onPick(((e.clientX - r.left) / r.width) * terrain.w, ((e.clientY - r.top) / r.height) * terrain.h); }} />
          <div className="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary bg-primary" style={{ left: `${(pos.x / CELL_M / terrain.w) * 100}%`, top: `${(pos.z / CELL_M / terrain.h) * 100}%` }} />
        </div>
      </div>
    </div>
  );
}
const hud = "size-11 shrink-0";

export function WalkWorld({ game, terrain, at, onExit }: { game: GameState; terrain: Terrain; at: { x: number; y: number }; onExit: () => void }) {
  const world = useMemo(() => new WalkSampler(terrain, game), [terrain, game]);
  const start = useMemo(() => world.spawn(at.x, at.y), [world, at]);
  const pos = useMemo<Pos>(() => ({ x: start.x, z: start.z, alt: 0 }), [start]);
  const input = useRef<Input>({ fwd: 0, strafe: 0, yaw: 0, pitch: 0, sprint: false, jump: false, fly: false, up: 0, mult: 1, fov: FOV, sound: false, warp: null });
  const [ready, setReady] = useState(false);
  const [sound, setSound] = useState(false);
  const [place, setPlace] = useState("");
  const [liveTick, setLiveTick] = useState(game.tick);

  const [fly, setFly] = useState(false);
  const [speed, setSpeed] = useState(0);
  const [picking, setPicking] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [minimapOpen, setMinimapOpen] = useState(true);
  const heading = useMemo(() => () => input.current.yaw, []);
  const travel = (cx: number, cy: number) => { input.current.warp = { x: cx * CELL_M, z: cy * CELL_M }; setFly(false); setPicking(false); };
  const hold = (field: "up" | "fwd" | "sprint", value: number | boolean) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => { e.currentTarget.setPointerCapture(e.pointerId); Object.assign(input.current, { [field]: value }); },
    onPointerUp: () => Object.assign(input.current, { [field]: field === "sprint" ? false : 0 }),
    onPointerCancel: () => Object.assign(input.current, { [field]: field === "sprint" ? false : 0 }),
    onLostPointerCapture: () => Object.assign(input.current, { [field]: field === "sprint" ? false : 0 }),
  });
  const surface = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  useEffect(() => { input.current.sound = sound; }, [sound]);
  useEffect(() => { input.current.fly = fly; input.current.mult = SPEEDS[speed]; }, [fly, speed]);
  const zoomBy = (d: number) => { input.current.fov = Math.max(20, Math.min(110, input.current.fov + d)); };

  useEffect(() => {
    const tick = () => { setPlace(world.describe(pos.x, pos.z) + (pos.alt > 3 ? ` • ${Math.round(pos.alt)} m up` : "")); setLiveTick(game.tick); };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [world, pos]);

  useEffect(() => {
    const keys = new Set<string>(), inp = input.current;
    const sync = () => {
      inp.fwd = (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0);
      inp.strafe = (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) - (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0);
      inp.sprint = keys.has("ShiftLeft") || keys.has("ShiftRight");
      inp.up = (keys.has("Space") ? 1 : 0) - (keys.has("KeyC") || keys.has("ControlLeft") ? 1 : 0);
    };
    const down = (e: KeyboardEvent) => {
      if (e.code === "Escape") { setToolsOpen(true); return; }
      if (e.code.startsWith("Arrow")) e.preventDefault();
      if (e.code === "Space") { inp.jump = true; e.preventDefault(); }
      if (!e.repeat) {
        if (e.code === "KeyF") setFly((v) => !v);
        if (e.code === "KeyG") setFly(false);
        if (e.code === "KeyQ") setSpeed((v) => (v + 1) % SPEEDS.length);
        if (e.code === "KeyM") { if (document.pointerLockElement) document.exitPointerLock(); setPicking((v) => !v); }
        const n = "1234".indexOf(e.key);
        if (n >= 0 && e.key) setSpeed(n);
      }
      if (e.code === "Minus") inp.fov = Math.min(110, inp.fov + 10);
      if (e.code === "Equal") inp.fov = Math.max(20, inp.fov - 10);
      keys.add(e.code); sync();
    };
    const wheel = (e: WheelEvent) => { inp.fov = Math.max(20, Math.min(110, inp.fov + e.deltaY * 0.03)); };
    const up = (e: KeyboardEvent) => { keys.delete(e.code); sync(); };
    const mouse = (e: MouseEvent) => { if (document.pointerLockElement === surface.current) look(e.movementX * 0.0022, e.movementY * 0.0022); };
    const look = (dx: number, dy: number) => { const k = inp.fov / FOV; inp.yaw -= dx * k; inp.pitch = Math.max(-1.5, Math.min(1.5, inp.pitch - dy * k)); };
    window.addEventListener("keydown", down); window.addEventListener("keyup", up); document.addEventListener("mousemove", mouse);
    window.addEventListener("wheel", wheel, { passive: true });

    // Touch: left half is a floating stick, right half drags the view.
    const el = surface.current;
    if (!el) return;
    let stick: { id: number; x: number; y: number } | null = null, view: { id: number; x: number; y: number } | null = null;
    const pd = (e: PointerEvent) => {
      if (e.pointerType === "mouse") { void el.requestPointerLock?.(); return; }
      if (e.clientX < window.innerWidth / 2 && !stick) {
        stick = { id: e.pointerId, x: e.clientX, y: e.clientY };
        if (ring.current) { ring.current.style.display = "block"; ring.current.style.left = `${e.clientX - 48}px`; ring.current.style.top = `${e.clientY - 48}px`; }
        if (knob.current) knob.current.style.transform = "translate(0px,0px)";
      } else if (!view) view = { id: e.pointerId, x: e.clientX, y: e.clientY };
    };
    const pm = (e: PointerEvent) => {
      if (stick?.id === e.pointerId) {
        let dx = (e.clientX - stick.x) / 48, dy = (e.clientY - stick.y) / 48;
        const l = Math.hypot(dx, dy);
        if (l > 1) { dx /= l; dy /= l; }
        inp.strafe = dx; inp.fwd = -dy; inp.sprint = l > 1.6;
        if (knob.current) knob.current.style.transform = `translate(${dx * 30}px,${dy * 30}px)`;
      } else if (view?.id === e.pointerId) {
        look((e.clientX - view.x) * 0.005, (e.clientY - view.y) * 0.005);
        view.x = e.clientX; view.y = e.clientY;
      }
    };
    const pu = (e: PointerEvent) => {
      if (stick?.id === e.pointerId) { stick = null; inp.fwd = inp.strafe = 0; inp.sprint = false; if (ring.current) ring.current.style.display = "none"; }
      if (view?.id === e.pointerId) view = null;
    };
    el.addEventListener("pointerdown", pd); window.addEventListener("pointermove", pm); window.addEventListener("pointerup", pu); window.addEventListener("pointercancel", pu);
    return () => {
      window.removeEventListener("wheel", wheel);
      window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); document.removeEventListener("mousemove", mouse);
      el.removeEventListener("pointerdown", pd); window.removeEventListener("pointermove", pm); window.removeEventListener("pointerup", pu); window.removeEventListener("pointercancel", pu);
      if (document.pointerLockElement === el) document.exitPointerLock();
    };
  }, []);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const target = window as unknown as { __walk?: unknown };
    target.__walk = { get position() { return { ...pos }; }, get tick() { return game.tick; }, get markers() { return localWarMarkers(game, pos.x, pos.z); }, warp: (x: number, z: number) => { input.current.warp = { x, z }; }, cities: (terrain.capitalCities ?? []).filter((c) => !!c).map((c) => ({name:c?.name,x:((c?.x ?? 0)+0.5)*CELL_M,z:((c?.y ?? 0)+0.5)*CELL_M})), get ready() { return ready; }, roads: () => world.roadSegmentsNear(pos.x, pos.z, 650), homes: () => world.homesNear(pos.x, pos.z, 650) };
    return () => { delete target.__walk; };
  }, [game, pos, ready]);
  return (
    <div className="fixed inset-0 z-[200] select-none bg-walk-sky" data-scene-ready={ready ? "" : undefined}>
      <Canvas dpr={[1, 1.5]} camera={{ fov: FOV, near: 0.5, far: WALK_FAR }} gl={{ antialias: false, powerPreference: "high-performance" }}>
        <Scene world={world} start={start} input={input} pos={pos} onReady={() => setReady(true)} />
      </Canvas>
      <div ref={surface} className="absolute inset-0 touch-none" />
      <div ref={ring} className="pointer-events-none absolute hidden size-24 rounded-full border-2 border-primary/50 bg-background/15">
        <div ref={knob} className="absolute left-1/2 top-1/2 -ml-5 -mt-5 size-10 rounded-full bg-foreground/70" />
      </div>
      <div className="pointer-events-none absolute left-1/2 top-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground/80" />
      <div className="pointer-events-none absolute left-3 top-3 max-w-[65%] rounded-md bg-background/90 px-3 py-1.5 text-sm font-semibold text-foreground">{place}<div aria-label="Live world time" className="mt-1 font-mono text-xs font-normal text-muted-foreground">Day {liveTick + 1} · {game.phase === 'play' ? 'World running' : 'Choose a country to start time'}</div></div>
      <Button variant="secondary" size="icon" className="absolute right-3 top-3 size-11" title={toolsOpen ? "Close tools" : "Open tools"} aria-label={toolsOpen ? "Close tools" : "Open tools"} aria-expanded={toolsOpen} onClick={() => { if (document.pointerLockElement) document.exitPointerLock(); setToolsOpen((v) => !v); }}>
        {toolsOpen ? <PanelRightClose /> : <PanelRightOpen />}
      </Button>
      {toolsOpen && <aside aria-label="Walk tools" className="absolute bottom-4 right-3 top-16 w-52 max-w-[calc(100%-1.5rem)] overflow-y-auto rounded-md border border-border bg-background/95 p-3 text-foreground">
        <h2 className="mb-3 text-sm font-semibold">Walk tools</h2>
        <Button variant="secondary" size="icon" className="mb-3" title={sound ? "Mute world sounds" : "Enable world sounds"} aria-label={sound ? "Mute world sounds" : "Enable world sounds"} onClick={() => setSound((v) => !v)}>{sound ? <Volume2 /> : <VolumeX />}</Button>
        <div className="mb-3 border-b border-border pb-3">
          <h3 className="mb-2 text-xs text-muted-foreground">Move</h3>
          <div className="flex gap-2">
            <Button variant="secondary" className={hud} title="Walk forward" aria-label="Walk forward" {...hold("fwd", 1)}><Footprints /></Button>
            <Button variant="secondary" className={hud} title="Run (hold)" aria-label="Run" {...hold("sprint", true)}><Gauge /></Button>
            <Button variant="secondary" className={hud} title="Jump" aria-label="Jump" onClick={() => { input.current.jump = true; }}><MoveUp /></Button>
          </div>
        </div>
        <div className="mb-3 border-b border-border pb-3">
          <h3 className="mb-2 text-xs text-muted-foreground">Fly</h3>
          <div className="flex gap-2">
            <Button variant={fly ? "default" : "secondary"} className={hud} title={fly ? "Land" : "Fly"} aria-label={fly ? "Land" : "Fly"} onClick={() => setFly((v) => !v)}>{fly ? <PlaneLanding /> : <Plane />}</Button>
            <Button variant="secondary" className={hud} disabled={!fly} title="Climb (hold)" aria-label="Climb" {...hold("up", 1)}><ArrowUp /></Button>
            <Button variant="secondary" className={hud} disabled={!fly} title="Descend (hold)" aria-label="Descend" {...hold("up", -1)}><ArrowDown /></Button>
          </div>
        </div>
        <div className="mb-3 border-b border-border pb-3">
          <h3 className="mb-2 text-xs text-muted-foreground">View</h3>
          <div className="flex gap-2">
            <Button variant="secondary" className={hud} title="Zoom in" aria-label="Zoom in" onClick={() => zoomBy(-15)}><ZoomIn /></Button>
            <Button variant="secondary" className={hud} title="Zoom out" aria-label="Zoom out" onClick={() => zoomBy(15)}><ZoomOut /></Button>
            <Button variant="secondary" className={hud} title="Change speed" aria-label="Change speed" onClick={() => setSpeed((v) => (v + 1) % SPEEDS.length)}>{SPEEDS[speed]}×</Button>
          </div>
        </div>
        <div className="mb-3 border-b border-border pb-3">
          <h3 className="mb-2 text-xs text-muted-foreground">Go to</h3>
          <div className="flex gap-2">
            <Button variant="secondary" className={hud} title="Toggle minimap" aria-label="Toggle minimap" onClick={() => setMinimapOpen((v) => !v)}><Map /></Button>
            <Button variant="secondary" className={hud} title="Choose where to land" aria-label="Choose where to land" onClick={() => setPicking(true)}><MapPin /></Button>
          </div>
        </div>
        <Button variant="outline" className="w-full" onClick={onExit}><X />Back to map</Button>
      </aside>}
      <WalkMinimap game={game} terrain={terrain} pos={pos} heading={heading} open={minimapOpen} onToggle={() => setMinimapOpen((v) => !v)} onPick={travel} />
      {picking && <LandingMap game={game} terrain={terrain} pos={pos} onClose={() => setPicking(false)} onPick={travel} />}
    </div>
  );
}

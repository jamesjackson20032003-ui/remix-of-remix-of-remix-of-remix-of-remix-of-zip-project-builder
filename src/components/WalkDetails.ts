import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { countryFlag } from '@/game/flags';
import { architectureFor, civilianRoute, localWarMarkers, walkDamage, type WalkMarker } from '@/game/walkLife';
import { buildingStyle, CELL_M, hash2, LOT, WATER_Y, type BuildingBlock, type TreeSpot, type WalkSampler } from '@/game/walkWorld';
import houseAsset from '@/assets/models/walk-house.glb.asset.json';
import treeAsset from '@/assets/models/walk-trees.glb.asset.json';
import personAsset from '@/assets/models/walk-human.glb.asset.json';
import footsteps from '@/assets/walk/footsteps.ogg.asset.json';
import impact from '@/assets/walk/impact.ogg.asset.json';
import { createWalkPeople } from './WalkPeople';
import { createWalkMilitary } from './WalkMilitary';
import { walkBorders } from '@/game/walkBorders';

const P = { stone: 0x77766c, wood: 0x705640, foliage: 0x637745, straw: 0xb6a069, smoke: 0x555552, skin: 0xc59370, lamp: 0xffc976, cloth: [0x577466, 0x986354, 0x747594, 0xaa974e] };
const loader = new GLTFLoader();
const assets = Promise.all([houseAsset, treeAsset, personAsset].map((a) => loader.loadAsync(a.url)));
interface Walker { x: number; z: number; path: { x: number; z: number }[]; next: number; direction: number; wait: number; heading: number; speed: number }

export function createWalkDetails(world: WalkSampler, group: THREE.Group, surface: (x: number, z: number) => number) {
  const owned: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(v: T) => { owned.push(v); return v; };
  let disposed = false, loaded = false, refresh = true;
  const dummy = new THREE.Object3D(), color = new THREE.Color(), pivotTemp = new THREE.Vector3(), clothTemp = new THREE.Color();
  const mesh = (g: THREE.BufferGeometry, c: number, cap: number, map?: THREE.Texture | null) => {
    const material = keep(new THREE.MeshStandardMaterial({ color: c, roughness: 0.87, ...(map ? { map } : {}) }));
    const m = new THREE.InstancedMesh(keep(g), material, cap); m.count = 0; m.frustumCulled = false; group.add(m); return m;
  };
  const put = (m: THREE.InstancedMesh, i: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0, rx = 0) => {
    dummy.position.set(x, y, z); dummy.scale.set(sx, sy, sz); dummy.rotation.set(rx, ry, 0); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix);
  };
  const finish = (m: THREE.InstancedMesh, count: number) => { m.count = count; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; };
  const box = () => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const extras = mesh(box(), P.wood, 1200), rocks = mesh(new THREE.IcosahedronGeometry(1, 0).translate(0, 0.45, 0), P.stone, 500);
  const grass = mesh(new THREE.ConeGeometry(0.35, 0.8, 3).translate(0, 0.4, 0), P.foliage, 360);
  const roof = mesh(new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0), P.wood, 500);
  const domes = mesh(new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), P.straw, 120);
  const lamp = mesh(new THREE.SphereGeometry(0.18, 5, 4), P.lamp, 150);
  (lamp.material as THREE.MeshStandardMaterial).emissive.setHex(P.lamp);
  const smoke = mesh(new THREE.IcosahedronGeometry(1, 1), P.smoke, 180);
  const smokeMat = smoke.material as THREE.MeshStandardMaterial; smokeMat.transparent = true; smokeMat.opacity = 0.35; smokeMat.depthWrite = false;
  const roadGeo = keep(new THREE.BufferGeometry()), road = new THREE.Mesh(roadGeo, keep(new THREE.MeshStandardMaterial({ color: P.straw, roughness: 1, side: THREE.DoubleSide }))); road.frustumCulled = false; group.add(road);
  const posts = mesh(box(), P.wood, 300), trenches = mesh(box(), P.stone, 300);
  const walls = mesh(box(), 0x99958a, 2400), coping = mesh(box(), 0x716e65, 2400), pillars = mesh(box(), 0x858277, 600);
  let people: ReturnType<typeof createWalkPeople> | null = null;
  const military = createWalkMilitary(world, group, surface);
  let houses: THREE.InstancedMesh | null = null, trees: THREE.InstancedMesh | null = null;
  const wind = { value: 0 };
  const renderedHouses = new Set<string>(), renderedTrees = new Set<string>();
  for (const m of [grass]) {
    (m.material as THREE.MeshStandardMaterial).onBeforeCompile = (sh) => {
      sh.uniforms['uWalkTime'] = wind;
      sh.vertexShader = 'uniform float uWalkTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.x += sin(uWalkTime * 1.2 + instanceMatrix[3].x * 0.2) * max(position.y,0.0) * 0.09;');
    };
  }
  const normalized = (scene: THREE.Group, target: number, removeFloor = false) => {
    const clone = scene.clone(true); clone.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(clone), size = b.getSize(new THREE.Vector3()), center = b.getCenter(new THREE.Vector3());
    const scale = target / Math.max(0.01, size.y), geos: THREE.BufferGeometry[] = [];
    let map: THREE.Texture | null = null;
    clone.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const g = o.geometry.clone().applyMatrix4(o.matrixWorld).translate(-center.x, -b.min.y, -center.z).scale(scale, scale, scale);
      if (removeFloor) {
        const src = g.index ? g.toNonIndexed() : g, pos = src.getAttribute('position'), indices: number[] = [];
        // Strip only flat baseplate faces, never the vertical lower trunk.
        for (let i = 0; i < pos.count; i += 3) {
          const hi = Math.max(pos.getY(i), pos.getY(i + 1), pos.getY(i + 2)), lo = Math.min(pos.getY(i), pos.getY(i + 1), pos.getY(i + 2));
          if (hi > 1.1 || hi - lo > 0.02) indices.push(i, i + 1, i + 2);
        }
        src.setIndex(indices); geos.push(src); if (src !== g) g.dispose();
      } else geos.push(g);
      const mat = Array.isArray(o.material) ? o.material[0] : o.material;
      if (mat instanceof THREE.MeshStandardMaterial && mat.map) map = mat.map;
    });
    // Standardise indexed/non-indexed geometry before combining.
    const flat = geos.map((g) => g.index ? g.toNonIndexed() : g);
    const geometry = mergeGeometries(flat, false) ?? new THREE.BoxGeometry();
    if (removeFloor) { geometry.computeBoundingBox(); geometry.translate(0, -(geometry.boundingBox?.min.y ?? 0), 0); }
    new Set([...geos, ...flat]).forEach((g) => g.dispose());
    return { geometry, map, scale, center, minY: b.min.y };
  };
  void assets.then(([house, tree, person]) => {
    if (disposed || !house || !tree || !person) return;
    const h = normalized(house.scene, 1), t = normalized(tree.scene, 7, true);
    houses = mesh(h.geometry, 0xffffff, 150, h.map); trees = mesh(t.geometry, 0x92a482, 450, t.map);
    (trees.material as THREE.MeshStandardMaterial).onBeforeCompile = (sh) => {
      sh.uniforms['uWalkTime'] = wind;
      sh.vertexShader = 'uniform float uWalkTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.x += sin(uWalkTime + instanceMatrix[3].z * 0.04) * pow(max(position.y,0.0)/7.0,2.0) * 0.18;');
    };
    people = createWalkPeople(person, group);
    loaded = true; refresh = true;
  }).catch((e: unknown) => { console.error('Walk asset loading failed', e); });

  const flags: { group: THREE.Group; material: THREE.MeshBasicMaterial; key: string }[] = [];
  for (let i = 0; i < 20; i++) {
    const g = new THREE.Group(), material = keep(new THREE.MeshBasicMaterial({ color: P.cloth[0], side: THREE.DoubleSide }));
    const geo = keep(new THREE.PlaneGeometry(2.4, 1.4, 8, 1)); geo.translate(1.2, 3.8, 0);
    const flag = new THREE.Mesh(geo, material); g.add(flag);
    const pole = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.07, 0.07, 4.6, 5).translate(0, 2.3, 0)), keep(new THREE.MeshStandardMaterial({ color: P.wood })));
    g.add(pole); g.visible = false; group.add(g); flags.push({ group: g, material, key: '' });
  }
  const flagTextures = new Map<string, THREE.Texture>(), failed = new Set<string>();
  const setFlag = (slot: number, owner: number, x: number, y: number, z: number) => {
    const f = flags[slot], e = world.s.empires[owner]; if (!f || !e) return;
    f.group.visible = true; f.group.position.set(x, y, z);
    const flag = countryFlag(world.s, e), candidates = [flag.src, ...(flag.fallbacks ?? [])].filter((v): v is string => !!v);
    const url = candidates.find((v) => !failed.has(v));
    f.material.color.setRGB(e.color[0] / 255, e.color[1] / 255, e.color[2] / 255);
    if (!url) { f.key = ''; f.material.map = null; f.material.needsUpdate = true; return; }
    if (f.key !== url) {
      f.key = url; f.material.map = null; f.material.needsUpdate = true;
      const cached = flagTextures.get(url);
      if (cached) { f.material.map = cached; f.material.color.setHex(0xffffff); f.material.needsUpdate = true; }
      else new THREE.TextureLoader().load(url, (tex) => {
        if (disposed) { tex.dispose(); return; }
        tex.colorSpace = THREE.SRGBColorSpace; flagTextures.set(url, keep(tex));
        refresh = true;
      }, undefined, () => { failed.add(url); refresh = true; });
    } else if (!f.material.map && flagTextures.has(url)) { f.material.map = flagTextures.get(url) ?? null; f.material.color.setHex(0xffffff); f.material.needsUpdate = true; }
    else if (f.material.map) f.material.color.setHex(0xffffff);
  };
  let buildingFlags: { x: number; y: number; z: number; owner: number }[] = [];
  let latestX = NaN, latestZ = NaN, damageKey = "";
  let observedBlocks: BuildingBlock[] = [];
  const rebuild = (x: number, z: number, blocks: BuildingBlock[], treeSpots: TreeSpot[]) => {
    latestX = x; latestZ = z; refresh = false; renderedHouses.clear(); renderedTrees.clear(); observedBlocks = blocks.filter((b) => Math.hypot(b.x-x,b.z-z)<220);
    damageKey = observedBlocks.map((b) => walkDamage(world.s,world.cellAt(b.x,b.z))).join(",");
    let nh = 0, nt = 0, ne = 0, nr = 0, nd = 0, nl = 0, ng = 0, nk = 0;
    buildingFlags = [];
    for (const b of blocks.filter((b) => b.tier === 0 && Math.hypot(b.x - x, b.z - z) <= 220).sort((a,b) => Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z)).slice(0,150)) {
      if (b.tier !== 0 || Math.hypot(b.x - x, b.z - z) > 220) continue;
      const cell = world.cellAt(b.x, b.z), e = world.s.empires[world.s.owner[cell]], style = buildingStyle(world.biomeAt(b.x, b.z));
      const type = architectureFor(e?.name ?? '', world.biomeAt(b.x, b.z)), y = surface(b.x, b.z), damage = walkDamage(world.s, cell);
      const height = b.height * (1 - damage * 0.65);
      if (houses && nh < 150 && !damage) {
        put(houses, nh, b.x, y, b.z, b.width, b.height, b.width); houses.setColorAt(nh++, color.setHex(style.walls[0])); renderedHouses.add(`${b.x}:${b.z}`);
      }
      const detailColor = damage ? P.stone : style.roof;
      if (type === 'adobe') {
        for (const sign of [-1, 1]) { extras.setColorAt(ne, color.setHex(style.walls[0])); put(extras, ne++, b.x, y + height, b.z + sign * b.width * 0.46, b.width, 0.8, 0.35); }
        if (hash2(cell, 2) < 0.3 && !damage) { put(domes, nd, b.x, y + height, b.z, 2.5, 2.5, 2.5); domes.setColorAt(nd++, color.setHex(style.roof)); }
      } else {
        const tiers = type === 'eastern' ? 2 : 1;
        for (let j = 0; j < tiers; j++) { put(roof, nr, b.x, y + height + j * 1.6, b.z, b.width * (0.85 - j * 0.2), type === 'alpine' ? 5 : 2.2, b.width * (0.85 - j * 0.2)); roof.setColorAt(nr++, color.setHex(detailColor)); }
      }
      // Chimney / annex / porch, with stable lot-level variation.
      extras.setColorAt(ne, color.setHex(damage ? P.stone : style.walls[1]));
      put(extras, ne++, b.x + 3.5, y + (damage ? 0 : height), b.z + 2, damage ? 3 : 0.7, damage ? 0.8 : 2, damage ? 2 : 0.7);
      if (ne < 1150) { extras.setColorAt(ne, color.setHex(style.walls[0])); put(extras, ne++, b.x - b.width / 2 - 1, y, b.z, 2, 1, 4); }
      if (buildingFlags.length < 6 && hash2(cell, 0, 92) < 0.08 && e) buildingFlags.push({ x: b.x - 6, y, z: b.z - 6, owner: e.id });
    }
    if (trees) for (const t of treeSpots) {
      if (Math.hypot(t.x - x, t.z - z) > 160 || nt >= 450 || t.kind === 3) continue;
      const y = surface(t.x, t.z); if (y <= WATER_Y) continue;
      renderedTrees.add(`${t.x}:${t.z}`);
      put(trees, nt++, t.x, y - 0.4, t.z, t.scale * (t.kind === 1 ? 0.7 : 1), t.scale * (t.kind === 1 ? 1.4 : 1), t.scale, hash2(t.x, t.z) * 6);
    }
    for (let dz = -110; dz < 110; dz += 11) for (let dx = -110; dx < 110; dx += 11) {
      const gx = Math.floor(x / 11) + Math.round(dx / 11), gz = Math.floor(z / 11) + Math.round(dz / 11);
      const wx = (gx + hash2(gx, gz, 81)) * 11, wz = (gz + hash2(gx, gz, 82)) * 11, h = surface(wx, wz), biome = world.biomeAt(wx, wz), seed = hash2(gx, gz, 80);
      if (!world.canStand(wx, wz) || h <= WATER_Y || world.urban(wx, wz) > 0.02 || world.onRoad(wx, wz, 6)) continue;
      if (seed < 0.13 && nk < 500) put(rocks, nk++, wx, h, wz, 0.4 + seed * 8, 0.3 + seed * 5, 0.8);
      if (seed > 0.78 && ng < 360 && ![4, 7, 13].includes(biome)) { grass.setColorAt(ng, color.setHex([2, 12, 14].includes(biome) ? P.straw : P.foliage)); put(grass, ng++, wx, h, wz, 0.6 + seed, 0.5 + seed, 0.6 + seed, hash2(gx, gz, 84) * 6.28); }
      if (seed > 0.15 && seed < 0.17 && ne < 1150 && [0, 3, 17].includes(biome)) { extras.setColorAt(ne, color.setHex(P.wood)); put(extras, ne++, wx, h, wz, 4, 0.4, 0.5, seed * 40); }
    }
    // Street lanterns, warm windows and market stalls stay within the nearby detail budget.
    for (let iz = Math.floor((z - 160) / (LOT * 4)); iz <= (z + 160) / (LOT * 4); iz++) for (let ix = Math.floor((x - 160) / (LOT * 4)); ix <= (x + 160) / (LOT * 4); ix++) {
      const wx = ix * LOT * 4 + LOT / 2, wz = iz * LOT * 4 + LOT / 2;
      if (world.urban(wx, wz) < 0.05 || !world.canStand(wx, wz) || nl >= 150) continue;
      const y = surface(wx, wz); extras.setColorAt(ne, color.setHex(P.wood)); put(extras, ne++, wx, y, wz, 0.15, 3, 0.15); put(lamp, nl++, wx, y + 3, wz, 1, 1, 1);
      if (hash2(ix, iz, 87) < 0.3) { extras.setColorAt(ne, color.setHex(P.straw)); put(extras, ne++, wx + 3, y, wz + 2, 3, 1, 1.5); }
    }
    const roadVertices: number[] = [];
    for (const { a, b } of world.roadSegmentsNear(x, z, 650)) {
      if (surface(a.x, a.z) <= WATER_Y || surface(b.x, b.z) <= WATER_Y) continue;
      const len=Math.max(1,Math.hypot(b.x-a.x,b.z-a.z)), dx=-(b.z-a.z)/len*1.7,dz=(b.x-a.x)/len*1.7;
      const points=[[a.x+dx,a.z+dz],[a.x-dx,a.z-dz],[b.x+dx,b.z+dz],[b.x-dx,b.z-dz]];
      for(const j of [0,1,2,1,3,2]) {const p=points[j]; if(p) roadVertices.push(p[0],surface(p[0],p[1])+0.045,p[1]);}
    }
    roadGeo.setAttribute('position',new THREE.Float32BufferAttribute(roadVertices,3)); roadGeo.computeVertexNormals();
    if (houses) finish(houses, nh); if (trees) finish(trees, nt);
    finish(extras, ne); finish(roof, nr); finish(domes, nd); finish(lamp, nl); finish(grass, ng); finish(rocks, nk);
  };
  const walkers: Walker[] = [];
  let markers: WalkMarker[] = [], updateTimer = 0, crowdTimer = 0, audioTimer = 0, clock = 0;
  let audioEnabled = false;
  const foot = new Audio(footsteps.url), boom = new Audio(impact.url); foot.volume = 0.15; boom.volume = 0.09;
  // Recorded CC0 effects, short bounded playback; no autoplay or persistent sound after exiting.
  const audio = (enabled: boolean) => { audioEnabled = enabled; if (!enabled) { foot.pause(); boom.pause(); } };
  const drawPerson = (i: number, x: number, y: number, z: number, heading: number, moving: boolean) => {
    const tint = color.setHex([0xffffff, 0xe8dacf, 0xdce5df, 0xe1dfec][i % 4] ?? 0xffffff);
    people?.draw(i, x, y, z, heading, moving, clock, tint);
  };

  const step = (dt: number, x: number, z: number, alt: number, walking: boolean) => {
    clock += dt; wind.value = clock; updateTimer -= dt; crowdTimer -= dt; audioTimer -= dt;
    if (updateTimer <= 0 || refresh) {
      const nextDamage = observedBlocks.map((b) => walkDamage(world.s,world.cellAt(b.x,b.z))).join(",");
      const damageChanged = nextDamage !== damageKey;
      updateTimer = 0.5; markers = localWarMarkers(world.s, x, z);
      let np = 0, nb = 0, nf = 0; flags.forEach((f) => { f.group.visible = false; });
      for (const b of buildingFlags) setFlag(nf++, world.s.owner[world.cellAt(b.x, b.z)], b.x, b.y, b.z);
      for (const m of markers) {
        const y = surface(m.x, m.z); if (y <= WATER_Y) continue;
        if (nf < 20) setFlag(nf++, m.owner, m.x - 3, y, m.z);
        if (m.kind === 'border' && np < 295) {
          put(posts, np++, m.x, y, m.z, 0.2, 2.3, 0.2); put(posts, np++, m.x + 4, y, m.z, 0.2, 2.3, 0.2); put(posts, np++, m.x + 2, y + 1.3, m.z, 4, 0.25, 0.25);
        } else if (m.kind === 'front' && nb < 296) {
          for (let j = 0; j < 4; j++) put(trenches, nb++, m.x + j * 1.5 - 3, y - 0.15, m.z, 1.3, 0.7, 1, m.heading);
        }
      }
      finish(posts, np); finish(trenches, nb);
      let nw = 0, npi = 0;
      for (const edge of walkBorders(world.s, x, z)) {
        const dx = edge.bx - edge.ax, dz = edge.bz - edge.az, heading = Math.atan2(dx, dz);
        for (let j = 0; j < 4 && nw < 2400; j++) {
          const wx = edge.ax + dx * (j + 0.5) / 4, wz = edge.az + dz * (j + 0.5) / 4;
          const y = surface(wx, wz); if (y <= WATER_Y || world.onRoad(wx, wz, 5)) continue;
          const a = surface(wx - dx / 8, wz - dz / 8), b = surface(wx + dx / 8, wz + dz / 8);
          const base = Math.min(y, a, b) - 0.4, height = Math.max(y, a, b) - base + 3.5;
          put(walls, nw, wx, base, wz, 0.65, height, CELL_M / 4 + 0.1, heading);
          put(coping, nw++, wx, base + height, wz, 0.85, 0.22, CELL_M / 4 + 0.15, heading);
          if (j === 0 && npi < 600) {
            const e = world.s.empires[edge.owner];
            if (e) pillars.setColorAt(npi, color.setRGB(e.color[0] / 255, e.color[1] / 255, e.color[2] / 255).lerp(clothTemp.setHex(0x858277), 0.65));
            put(pillars, npi++, wx, base, wz, 1, height + 0.5, 1);
          }
        }
      }
      finish(walls, nw); finish(coping, nw); finish(pillars, npi);
      refresh = damageChanged;
    }
    if (crowdTimer <= 0) {
      crowdTimer = 2;
      const count = Math.min(24, world.crowd(x, z, 24));
      while (walkers.length < count) walkers.push({ x: NaN, z: NaN, path: [], next: 1, direction: 1, wait: 0, heading: 0, speed: 1.1 + hash2(walkers.length, 0) * 0.5 });
      walkers.length = count;
      walkers.forEach((p, i) => {
        if (Number.isFinite(p.x) && Math.hypot(p.x - x, p.z - z) < 180) return;
        const a = hash2(i, Math.floor(x / 50), 64) * Math.PI * 2, d = 12 + hash2(i, Math.floor(z / 50), 65) * 70;
        p.path = civilianRoute(world, x + Math.cos(a) * d, z + Math.sin(a) * d, i);
        const start = Math.min(p.path.length - 1, Math.floor(p.path.length / 2));
        const at = p.path[start]; p.x = at?.x ?? NaN; p.z = at?.z ?? NaN; p.direction = start < p.path.length - 1 ? 1 : -1; p.next = start + p.direction;
      });
    }
    military.step(markers, clock, x, z); people?.begin();
    let n = 0;
    if (alt < 80) {
      for (let i = 0; i < walkers.length; i++) {
        const p = walkers[i]; if (!p || !Number.isFinite(p.x)) continue;
        const dest = p.path[p.next], moving = !!dest && p.wait <= 0;
        p.wait -= dt;
        if (moving && dest) {
          const dx = dest.x - p.x, dz = dest.z - p.z, length = Math.hypot(dx, dz), step = Math.min(length, p.speed * dt);
          const targetHeading = Math.atan2(dx, dz);
          p.heading += Math.atan2(Math.sin(targetHeading - p.heading), Math.cos(targetHeading - p.heading)) * (1 - Math.exp(-6 * dt));
          const nx = p.x + dx / Math.max(length, 0.001) * step, nz = p.z + dz / Math.max(length, 0.001) * step;
          if (world.canStand(nx, nz)) { p.x = nx; p.z = nz; } else { p.direction *= -1; p.next = Math.max(0, Math.min(p.path.length - 1, p.next + p.direction)); p.wait = 2; }
          if (length < 0.3) { if (p.next === p.path.length - 1 || p.next === 0) p.direction *= -1; p.next += p.direction; p.wait = 2 + hash2(i, p.next, 88) * 5; }
        }
        drawPerson(n++, p.x, surface(p.x, p.z), p.z, p.heading, moving);
      }
    }
    people?.finish(); military.finish();
    let ns = 0;
    for (const m of markers) if (m.kind === 'front' || m.kind === 'impact') {
      for (let j = 0; j < 3 && ns < 180; j++) {
        const t = (clock * 0.22 + j / 3 + hash2(m.x, m.z)) % 1, k = 0.8 + t * 4;
        put(smoke, ns++, m.x + t * 5, surface(m.x, m.z) + 1 + t * 17, m.z, k, k * 1.3, k);
      }
    }
    finish(smoke, ns);
    flags.forEach((f, i) => { if (!f.group.visible) return; const flag = f.group.children[0]; if (!(flag instanceof THREE.Mesh)) return;
      const p = flag.geometry.getAttribute('position'); for (let j = 0; j < p.count; j++) p.setZ(j, Math.sin(clock * 2 + p.getX(j) * 2 + i) * p.getX(j) * 0.08); p.needsUpdate = true;
    });
    if (audioEnabled && !document.hidden && audioTimer <= 0) {
      audioTimer = walking ? 0.65 : 4;
      if (walking && alt < 2) { foot.currentTime = 0; void foot.play().catch(() => {}); }
      if (ns && clock % 7 < 0.7) { boom.currentTime = 0; void boom.play().catch(() => {}); }
    }
  };
  return { rebuild, step, audio, replacesBuilding: (x: number,z: number) => renderedHouses.has(`${x}:${z}`), replacesTree: (x: number,z: number) => renderedTrees.has(`${x}:${z}`), get ready() { return loaded && military.ready; }, get needsRebuild() { return refresh && loaded; }, get metrics() { return { civilians: walkers.filter((p) => Number.isFinite(p.x)).length, markers: markers.length, loaded, x: latestX, z: latestZ }; }, dispose() { disposed = true; foot.pause(); boom.pause(); people?.dispose(); military.dispose(); owned.forEach((d) => d.dispose()); } };
}

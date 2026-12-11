import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WATER_Y, WALK_FAR, type WalkSampler } from '@/game/walkWorld';
import type { WalkMarker } from '@/game/walkLife';
import tentAsset from '@/assets/models/walk-tent.glb.asset.json';
import siloAsset from '@/assets/models/walk-silo.glb.asset.json';

const loader = new GLTFLoader();
const models = Promise.all([loader.loadAsync(tentAsset.url), loader.loadAsync(siloAsset.url)]);
function geometryOf(root: THREE.Group, match: (name: string) => boolean, height: number) {
  root.updateMatrixWorld(true); const pieces: THREE.BufferGeometry[] = [];
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !match(o.name)) return;
    const g = o.geometry.clone().applyMatrix4(o.matrixWorld), flat = g.index ? g.toNonIndexed() : g;
    if (flat !== g) g.dispose();
    const mat = Array.isArray(o.material) ? o.material[0] : o.material;
    const color = mat instanceof THREE.MeshStandardMaterial ? mat.color : new THREE.Color(0x969b8b);
    const colors = new Float32Array(flat.getAttribute('position').count * 3);
    for (let i = 0; i < colors.length; i += 3) { colors[i] = color.r; colors[i + 1] = color.g; colors[i + 2] = color.b; }
    flat.setAttribute('color', new THREE.BufferAttribute(colors, 3)); flat.deleteAttribute('uv'); flat.deleteAttribute('tangent'); pieces.push(flat);
  });
  const g = mergeGeometries(pieces, false); pieces.forEach((p) => p.dispose());
  if (!g) return null;
  g.computeBoundingBox(); const b = g.boundingBox!; const c = b.getCenter(new THREE.Vector3()), size = b.getSize(new THREE.Vector3()), k = height / Math.max(size.y, 0.01);
  g.translate(-c.x, -b.min.y, -c.z).scale(k, k, k); return g;
}
export function createWalkMilitary(world: WalkSampler, group: THREE.Group, surface: (x: number, z: number) => number) {
  const owned: THREE.InstancedMesh[] = [], dummy = new THREE.Object3D(); let disposed = false, ready = false;
  const inst = (g: THREE.BufferGeometry, color: number, cap: number, vertexColors = false) => {
    const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.9, vertexColors }), cap); m.count = 0; m.frustumCulled = false; group.add(m); owned.push(m); return m;
  };
  const box = () => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const crates = inst(box(), 0x76694e, 96), pads = inst(box(), 0x777c70, 32);
  const radars = inst(new THREE.SphereGeometry(1.5, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0xa3afa0, 16);
  const fire = inst(new THREE.IcosahedronGeometry(1, 0), 0xd88632, 24); (fire.material as THREE.MeshStandardMaterial).emissive.setHex(0xf98028);
  const cloud = inst(new THREE.IcosahedronGeometry(1, 2), 0x999287, 80);
  const scorch = inst(new THREE.CylinderGeometry(1, 1, 0.1, 24), 0x282721, 16);
  const ring = inst(new THREE.TorusGeometry(1, 0.018, 4, 48).rotateX(Math.PI / 2), 0xd8c8a5, 16);
  const trails = inst(new THREE.CylinderGeometry(0.18, 0.45, 5, 6), 0xf3d8a0, 96); (trails.material as THREE.MeshStandardMaterial).emissive.setHex(0xdd8833);
  (trails.material as THREE.MeshStandardMaterial).fog = false;
  const exhaust = inst(new THREE.SphereGeometry(1, 6, 4), 0xffe7b5, 64);
  const exhaustMat = exhaust.material as THREE.MeshStandardMaterial; exhaustMat.emissive.setHex(0xffb448); exhaustMat.emissiveIntensity = 3; exhaustMat.fog = false;
  let tents: THREE.InstancedMesh | null = null, silos: THREE.InstancedMesh | null = null, rockets: THREE.InstancedMesh | null = null;
  void models.then(([tent, silo]) => {
    if (disposed || !tent || !silo) return;
    const tg = geometryOf(tent.scene, () => true, 3), sg = geometryOf(silo.scene, (n) => /001-|002-/.test(n), 2), rg = geometryOf(silo.scene, (n) => /003-|004-|005-/.test(n), 5);
    if (tg) tents = inst(tg, 0xffffff, 24, true);
    if (sg) silos = inst(sg, 0xffffff, 16, true);
    if (rg) rockets = inst(rg, 0xffffff, 96, true);
    if (rockets) (rockets.material as THREE.MeshStandardMaterial).fog = false;
    ready = true;
  }).catch((e: unknown) => console.error('Walk military models failed to load', e));
  const put = (m: THREE.InstancedMesh | null, i: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, ry = 0, rx = 0) => {
    if (!m || i >= m.instanceMatrix.count) return;
    dummy.position.set(x, y, z); dummy.scale.set(sx, sy, sz); dummy.rotation.set(rx, ry, 0); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix); m.count = Math.max(m.count, i + 1);
  };
  return {
    get ready() { return ready; },
    step(markers: WalkMarker[], clock: number, viewerX = 0, viewerZ = 0) {
      for (const m of owned) m.count = 0;
      let nt = 0, nc = 0, np = 0, ns = 0, nr = 0, nf = 0, ng = 0, nb = 0, nk = 0, nx = 0, nd = 0, ne = 0;
      for (const m of markers) {
        const y = surface(m.x, m.z);
        if (m.kind === 'impact') {
          const nuclear = m.weapon === 'nuke', age = m.age ?? 0, radius = Math.max(6, m.radius ?? 10);
          if (y > WATER_Y && nb < 16) put(scorch, nb++, m.x, y + 0.12, m.z, radius, 1, radius);
          if (age < 55 && nk < 16) { const r = radius * (0.3 + age / 25); put(ring, nk++, m.x, y + 0.4, m.z, r, r, r); }
          if (nuclear && age < 120 && ng < 76) {
            const grow = Math.min(1, 0.15 + age / 30), h = radius * 2.5 * grow;
            put(cloud, ng++, m.x, y + h * 0.45, m.z, radius * 0.24, h * 0.55, radius * 0.24);
            put(cloud, ng++, m.x, y + h, m.z, radius * grow, radius * 0.48 * grow, radius * grow);
            for (let j = 0; j < 6 && ng < 80; j++) { const a = j * Math.PI / 3; put(cloud, ng++, m.x + Math.cos(a) * radius * 0.65 * grow, y + h, m.z + Math.sin(a) * radius * 0.65 * grow, radius * 0.5 * grow, radius * 0.42 * grow, radius * 0.5 * grow); }
          }
          if (age < 25 && nf < 24) { const r = radius * Math.max(0.1, 1 - age / 25); put(fire, nf++, m.x, y + r, m.z, r, r, r); }
          continue;
        }
        if (m.kind === 'missile' || m.kind === 'interceptor') {
          if (nr >= 80) continue;
          // Project beyond-range flights into the horizon; never change their live map position.
          const distance = Math.hypot(m.x - viewerX, m.z - viewerZ), projection = Math.min(1, WALK_FAR * 0.8 / Math.max(1, distance));
          const wx = viewerX + (m.x - viewerX) * projection, wz = viewerZ + (m.z - viewerZ) * projection;
          const h = Math.max(8, (m.altitude ?? 8) * projection), sy = surface(wx, wz) + h;
          const k = Math.max(m.kind === 'interceptor' ? 0.35 : 0.7, Math.min(distance, WALK_FAR * 0.8) / 1500);
          put(rockets, nr++, wx, sy, wz, k, k, k, m.heading, Math.PI / 2);
          if (nx < 96) put(trails, nx++, wx - Math.sin(m.heading) * 18 * k, sy, wz - Math.cos(m.heading) * 18 * k, k * 1.8, k * 6, k * 1.8, m.heading, Math.PI / 2);
          if (ne < 64) put(exhaust, ne++, wx - Math.sin(m.heading) * 3 * k, sy, wz - Math.cos(m.heading) * 3 * k, k, k, k);
          continue;
        }
        if (y <= WATER_Y) continue;
        if (m.kind === 'silo' && ns < 16) put(silos, ns++, m.x, y, m.z);
        if (m.kind === 'sam' && np < 16) {
          put(pads, np++, m.x, y, m.z, 5, 1, 4);
          put(radars, nd++, m.x + 3, y + 3, m.z, 1, 1, 1, clock * 0.3, Math.PI / 3);
          for (let j = 0; j < 3 && nr < 96; j++) put(rockets, nr++, m.x + j - 1, y + 1, m.z, 0.3, 0.6, 0.3, m.heading, Math.PI / 4);
        }
        if (m.kind === 'launch' && nx < 64) put(trails, nx++, m.x, y + 4, m.z, 4, 2 + Math.sin(clock * 8), 4);
        if (m.kind === 'garrison' && nt < 22) {
          for (let j = 0; j < 2; j++) put(tents, nt++, m.x + 8 + j * 9, y, m.z + 7, 1, 1, 1, m.heading);
          for (let j = 0; j < 3 && nc < 96; j++) put(crates, nc++, m.x + 7 + j * 2, y, m.z + 2, 1.5, 1.2, 1.2);
          if (nf < 24) put(fire, nf++, m.x + 5, y + 0.3, m.z + 5, 0.5, 0.6 + Math.sin(clock * 9) * 0.1, 0.5);
        }
      }
    },
    finish() { for (const m of owned) m.instanceMatrix.needsUpdate = true; },
    dispose() { disposed = true; for (const m of owned) { group.remove(m); m.geometry.dispose(); (m.material as THREE.Material).dispose(); } },
  };
}
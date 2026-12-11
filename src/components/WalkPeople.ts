import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';

// Bake the licensed rig's real walking clip once, then instance each pose.
// Crowds never allocate skeletons or animation mixers each frame.
export function createWalkPeople(asset: GLTF, group: THREE.Group) {
  const root = clone(asset.scene), mixer = new THREE.AnimationMixer(root);
  const clip = asset.animations.find((c) => c.name === 'walk');
  const idle = asset.animations.find((c) => c.name === 'idle');
  const bounds = new THREE.Box3().setFromObject(root), center = bounds.getCenter(new THREE.Vector3()), scale = 1.72 / Math.max(0.01, bounds.getSize(new THREE.Vector3()).y);
  const meshes: THREE.InstancedMesh[] = [], counts = new Array<number>(9).fill(0);
  let texture: THREE.Texture | null = null;
  for (let frame = 0; frame < 9; frame++) {
    mixer.stopAllAction(); const actionClip = frame === 8 ? idle : clip;
    if (actionClip) { mixer.clipAction(actionClip).play(); mixer.setTime(frame === 8 ? 0 : frame / 8 * actionClip.duration); }
    root.updateMatrixWorld(true);
    const geometries: THREE.BufferGeometry[] = [];
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const g = o.geometry.clone(), p = g.getAttribute('position'), v = new THREE.Vector3();
      if (o instanceof THREE.SkinnedMesh) {
        o.skeleton.update();
        for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); o.applyBoneTransform(i, v); p.setXYZ(i, v.x, v.y, v.z); }
      }
      g.deleteAttribute('skinIndex'); g.deleteAttribute('skinWeight');
      g.applyMatrix4(o.matrixWorld).translate(-center.x, -bounds.min.y, -center.z).scale(scale, scale, scale); g.computeVertexNormals();
      const flat = g.index ? g.toNonIndexed() : g; if (flat !== g) g.dispose(); geometries.push(flat);
      const material = Array.isArray(o.material) ? o.material[0] : o.material;
      if (material instanceof THREE.MeshStandardMaterial && material.map) texture = material.map;
    });
    const geometry = mergeGeometries(geometries, false);
    geometries.forEach((g) => g.dispose());
    if (!geometry) continue;
    const material = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9 });
    const mesh = new THREE.InstancedMesh(geometry, material, 96); mesh.count = 0; mesh.frustumCulled = false; group.add(mesh); meshes.push(mesh);
  }
  mixer.uncacheRoot(root);
  const dummy = new THREE.Object3D();
  return {
    begin() { counts.fill(0); },
    draw(i: number, x: number, y: number, z: number, heading: number, moving: boolean, clock: number, tint: THREE.Color) {
      const frame = moving ? Math.floor((clock * 1.5 + i * 0.13) * 8) % 8 : 8;
      const mesh = meshes[frame], count = counts[frame] ?? 0; if (!mesh || count >= 96) return;
      const height = 0.94 + (i % 7) * 0.02;
      dummy.position.set(x, y, z); dummy.scale.set(height, height, height); dummy.rotation.set(0, heading, 0); dummy.updateMatrix();
      mesh.setMatrixAt(count, dummy.matrix); mesh.setColorAt(count, tint); counts[frame] = count + 1;
    },
    finish() { meshes.forEach((m, i) => { m.count = counts[i] ?? 0; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }); },
    dispose() { meshes.forEach((m) => { group.remove(m); m.geometry.dispose(); (m.material as THREE.Material).dispose(); }); },
  };
}
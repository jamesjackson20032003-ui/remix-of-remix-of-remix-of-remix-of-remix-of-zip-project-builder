import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { WalkSampler } from '@/game/walkWorld';
vi.mock('three/addons/loaders/GLTFLoader.js', () => ({ GLTFLoader: class {
  async loadAsync() {
    const scene = new THREE.Group();
    for (const name of ['squad-tent', '001-collar', '002-door', '003-stage', '004-stage', '005-shroud']) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()); mesh.name = name; scene.add(mesh);
    }
    return { scene };
  }
} }));
import { createWalkMilitary } from './WalkMilitary';
describe('live military scene', () => {
  it('projects far-away missiles inside the viewing range while keeping them airborne', async () => {
    const group = new THREE.Group(), scene = createWalkMilitary({} as WalkSampler, group, () => 2);
    await Promise.resolve(); await Promise.resolve();
    scene.step([{ x: 30000, z: 0, kind: 'missile', owner: 0, heading: Math.PI / 2, moving: true, key: 'far', altitude: 550 }], 2, 0, 0);
    const matrix = new THREE.Matrix4(), position = new THREE.Vector3();
    let drawn = 0;
    for (const mesh of group.children) if (mesh instanceof THREE.InstancedMesh && mesh.count) {
      mesh.getMatrixAt(0, matrix); position.setFromMatrixPosition(matrix);
      expect(Math.hypot(position.x, position.z)).toBeLessThan(10000);
      expect(position.y).toBeGreaterThan(100); drawn++;
    }
    expect(drawn).toBe(3); scene.dispose();
  });
  it('draws nuclear clouds only for nuclear impacts and removes ended effects', async () => {
    const group = new THREE.Group(), world = {} as WalkSampler;
    const scene = createWalkMilitary(world, group, () => 2);
    await Promise.resolve(); await Promise.resolve();
    expect(scene.ready).toBe(true);
    const impact = { x: 20, z: 20, owner: 0, kind: 'impact' as const, heading: 0, moving: false, key: 'test', age: 30, radius: 20 };
    scene.step([{ ...impact, weapon: 'conventional' }], 2);
    const count = () => group.children.reduce((n, m) => n + (m instanceof THREE.InstancedMesh ? m.count : 0), 0);
    const conventional = count();
    scene.step([{ ...impact, weapon: 'nuke' }], 2);
    expect(count()).toBeGreaterThan(conventional);
    scene.step([], 3); expect(count()).toBe(0); scene.dispose(); expect(group.children).toHaveLength(0);
  });
  it('renders silos, SAM batteries, encampments and missiles from observed markers', async () => {
    const group = new THREE.Group(), scene = createWalkMilitary({} as WalkSampler, group, () => 2);
    await Promise.resolve(); await Promise.resolve();
    scene.step(['silo', 'sam', 'garrison', 'missile', 'launch'].map((kind, i) => ({ x: i * 20, z: 20, kind: kind as 'silo' | 'sam' | 'garrison' | 'missile' | 'launch', owner: 0, heading: 0, moving: false, key: String(i) })), 2);
    scene.finish();
    expect(group.children.filter((m) => m instanceof THREE.InstancedMesh && m.count > 0).length).toBeGreaterThanOrEqual(7);
    for (const mesh of group.children) if (mesh instanceof THREE.InstancedMesh) expect(Array.from(mesh.instanceMatrix.array).every(Number.isFinite)).toBe(true);
    scene.dispose();
  });
});

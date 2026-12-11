import { describe, expect, it } from 'vitest';
import { cityRoads, RoadIndex, roadDistance } from './walkRoads';
import { WalkSampler, CELL_M } from './walkWorld';
import { civilianRoute } from './walkLife';
import type { Terrain } from './terrain';
import type { GameState } from './state';
const terrain = (): Terrain => ({ w: 100, h: 100, terrain: new Uint8Array(10000).fill(1), biome: new Uint8Array(10000), landCount: 10000,
  capitalCities: [{ x: 10, y: 50, name: 'West' }, { x: 85, y: 50, name: 'East' }, { x: 50, y: 10, name: 'North' }] } as unknown as Terrain);
describe('walk roadside life', () => {
  it('connects multiple cities without duplicate edges or ocean roads', () => {
    const t = terrain(), cities = [{ x: 210, z: 1010 }, { x: 1710, z: 1010 }, { x: 1010, z: 210 }];
    expect(cityRoads(t, cities)).toHaveLength(3);
    for (let z = 0; z < 100; z++) for (let x = 45; x < 55; x++) t.terrain[z * 100 + x] = 0;
    expect(cityRoads(t, cities).every((r) => r.every((p) => t.terrain[Math.floor(p.z / CELL_M) * 100 + Math.floor(p.x / CELL_M)] === 1))).toBe(true);
    expect(cityRoads(t, cities).some((r) => r[0]?.x === 210 && r[r.length - 1]?.x === 1710)).toBe(false);
  });
  it('keeps roadside homes stable, clear of roads, and blocks their walls', () => {
    const t = terrain(), s = { owner: new Int16Array(10000), empires: [{ name: 'Test' }] } as unknown as GameState;
    const world = new WalkSampler(t, s), homes = world.homesNear(1000, 1000, 1200);
    expect(homes.length).toBeGreaterThan(0);
    for (const home of homes) { expect(world.onRoad(home.x, home.z, 9)).toBe(false); expect(world.canTraverse(home.x, home.z)).toBe(false); }
    world.focus(1800, 1800);
    expect(world.homesNear(1000, 1000, 1200)).toEqual(homes);
  });
  it('keeps pedestrians on a single road and out of homes', () => {
    const t = terrain(), s = { owner: new Int16Array(10000), empires: [{ name: 'Test' }] } as unknown as GameState;
    const world = new WalkSampler(t, s), route = civilianRoute(world, 900, 1000, 3);
    expect(route.length).toBeGreaterThan(1);
    expect(route.every((p) => world.canStand(p.x, p.z) && world.onRoad(p.x, p.z, 4))).toBe(true);
  });
  it('queries continuous segments rather than joining unrelated roads', () => {
    const paths = [[{ x: 0, z: 0 }, { x: 20, z: 0 }], [{ x: 0, z: 8 }, { x: 20, z: 8 }]];
    const index = new RoadIndex(paths);
    expect(index.near(10, 4, 5)).toHaveLength(2);
    expect(roadDistance({ x: 10, z: 3 }, paths[0]![0]!, paths[0]![1]!)).toBe(3);
  });
});
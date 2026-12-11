import { describe, expect, it } from 'vitest';
import { BIOME_CAPACITY, BIOME_NAMES, BIOME_RGB, biomeGrid, extremeBiome, referenceBiome } from './biomes';
import { historicalMap } from './historicalMaps';
import { SCENARIOS } from './scenarios';
import { invertLocation, invertUsaLocation, projectLocation } from './projection';
import { biomeColor } from './topography';
import { LAND, type Terrain } from './terrain';

function terrain(w = 96, h = 64): Terrain {
  return { w, h, terrain: new Uint8Array(w*h).fill(LAND), landDist: new Uint16Array(w*h).fill(8) } as Terrain;
}
describe('reference-calibrated ecological geography', () => {
  it('includes all 18 reference categories, capacities and colours', () => {
    expect(BIOME_NAMES).toHaveLength(18);
    expect(BIOME_CAPACITY).toHaveLength(18);
    expect(BIOME_RGB).toHaveLength(18);
    expect(new Set(BIOME_NAMES).size).toBe(18);
  });
  it.each([
    ['Sahara',15,24,4], ['Amazon',-63,-4,1], ['Congo',23,-2,1],
    ['London',-.12,51.5,0], ['Siberia',100,60,3], ['Greenland',-42,73,7],
    ['Tibet',88,32,6], ['Madrid',-4,40,9], ['Alaska',-149,65,3],
  ])('matches the reference biome at %s', (_name,lon,lat,id) => {
    expect(referenceBiome(Number(lon),Number(lat))).toBe(id);
  });
  it('wraps longitude across the date line without moving ecological zones', () => {
    expect(referenceBiome(100,60)).toBe(3);
    expect(referenceBiome(460,60)).toBe(3);
    expect(referenceBiome(-260,60)).toBe(3);
  });
  it('uses the same cached geography in terrain rendering without invented alpine strips', () => {
    const t=terrain(100,80); t.geoBounds={west:-5,east:5,south:48,north:55};
    t.mountain=new Uint8Array(8000).fill(150);
    const [x,y]=projectLocation(-.12,51.5,t.w,t.h,t.geoBounds), c=Math.floor(y)*t.w+Math.floor(x);
    const grid=biomeGrid(t);
    expect([0,2,3]).toContain(grid[c]);
    expect(biomeGrid(t)).toBe(grid);
    expect(biomeColor(t,c,0)).toEqual(BIOME_RGB[grid[c]]);
  });
  it('handles mainland USA, Alaska and Hawaii using their separate inset coordinates', () => {
    const t=terrain(200,160); t.geoUsa=true;
    const grid=biomeGrid(t);
    let checked=0, same=0;
    for (let y=0;y<t.h;y+=3) for (let x=0;x<t.w;x+=3) {
      const ll=invertUsaLocation(x+.5,y+.5,t.w,t.h), expected=referenceBiome(ll[0],ll[1]);
      if (expected===null) continue;
      if (grid[y*t.w+x]===expected) same++; checked++;
    }
    expect(checked).toBeGreaterThan(100);
    expect(same/checked).toBeGreaterThan(.5);
  });
  it('gives fictional geography deterministic organic zones and excludes water/bridges', () => {
    const t=terrain(); t.rowLat=new Float32Array(t.h).fill(64);
    t.terrain[0]=0; t.bridge=new Uint8Array(t.w*t.h); t.bridge[1]=1;
    const a=biomeGrid(t);
    expect(a[0]).toBe(0); expect(a[1]).toBe(0);
    const b=terrain(); b.rowLat=t.rowLat;
    expect(Array.from(a.slice(2))).toEqual(Array.from(biomeGrid(b).slice(2)));
    // A uniform latitude row must not create a straight biome-band boundary.
    expect(new Set(a.slice(32*t.w,33*t.w)).size).toBeGreaterThan(1);
  });
  it('gives small regional maps a varied woodland/grassland mosaic instead of one block', () => {
    const t=terrain(200,240); t.geoBounds={west:-6,east:2,south:50,north:58.5};
    const grid=biomeGrid(t), counts=new Map<number,number>();
    for (const id of grid) if (id) counts.set(id,(counts.get(id)??0)+1);
    const land=[...counts.values()].reduce((a,b)=>a+b,0);
    expect(land).toBeGreaterThan(0);
    expect([...counts.values()].filter(n=>n/land>.03).length).toBeGreaterThanOrEqual(2);
  });
  it('recognizes every added extreme ecological category', () => {
    for (const id of [4,5,6,7,11,13]) expect(extremeBiome(id)).toBe(true);
    for (const id of [0,1,2,3,8,9,10,12,14,15,16,17]) expect(extremeBiome(id)).toBe(false);
  });
  it('samples every geographic scenario before play, independently of its historical date', async () => {
    const sources=new Set(SCENARIOS.flatMap(sc=>sc.map.source ? [sc.map.source] : []));
    expect(sources.size).toBeGreaterThan(30);
    for (const source of sources) {
      if (source==='usaStates') continue;
      const map=await historicalMap(source), t=terrain(); t.geoBounds=map.bounds;
      const grid=biomeGrid(t); let checked=0, same=0;
      for (let y=0;y<t.h;y+=5) for (let x=0;x<t.w;x+=5) {
        const ll=invertLocation(x+.5,y+.5,t.w,t.h,map.bounds), expected=referenceBiome(ll[0],ll[1]);
        if (expected===null) continue;
        if (grid[y*t.w+x]===expected) same++; checked++;
      }
      expect(checked,source).toBeGreaterThan(0);
      // Detail patches and edge warping vary cells, but the atlas still dominates.
      expect(same/checked,source).toBeGreaterThan(.45);
      expect(biomeGrid(t),source).toBe(grid);
    }
  });
});
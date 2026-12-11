import { describe, expect, it } from 'vitest';
import { populationRegion, populationRegionName, territoryPopulationWeights } from './populationGeography';
import { populationHeat } from './populationField';
import { historicalPopulation } from './demographics';
import { invertLocation } from './projection';
import type { Terrain } from './terrain';

describe('geographic colonial population', () => {
  it('identifies colonies separately from their sovereign capital', () => {
    expect(populationRegionName(populationRegion(-0.13, 51.5))).toBe('United Kingdom');
    expect(populationRegionName(populationRegion(77.2, 28.6))).toBe('India');
    expect(populationRegionName(populationRegion(3.4, 6.5))).toBe('Nigeria');
  });
  it('keeps Indian territory populous even with twenty times more capital pull in Britain', () => {
    const w = 360, h = 240, geoBounds = { west: -15, east: 100, south: 0, north: 62 };
    const weights = new Float64Array(w * h), owner = new Int16Array(w * h).fill(-1), india: number[] = [], britain: number[] = [];
    for (let c = 0; c < weights.length; c++) {
      const [lon, lat] = invertLocation(c % w + 0.5, Math.floor(c / w) + 0.5, w, h, geoBounds);
      if (!(lon >= -9 && lon <= 3 && lat >= 49 && lat <= 60) && !(lon >= 67 && lon <= 98 && lat >= 6 && lat <= 36)) continue;
      const name = populationRegionName(populationRegion(lon, lat));
      if (name !== 'India' && name !== 'United Kingdom') continue;
      owner[c] = 0; weights[c] = name === 'India' ? 1 : 20;
      (name === 'India' ? india : britain).push(c);
    }
    const t = { w, h, geoBounds, geoUsa: false } as Terrain;
    territoryPopulationWeights(t, owner, weights, 1939, historicalPopulation);
    const indianTotal = india.reduce((v, c) => v + (weights[c] ?? 0), 0), britishTotal = britain.reduce((v, c) => v + (weights[c] ?? 0), 0);
    expect(indianTotal).toBeGreaterThan(britishTotal * 5);
    // Changing metropolitan settlement intensity cannot change territory budgets.
    const changed = new Float64Array(weights.length);
    india.forEach(c => { changed[c] = 1; }); britain.forEach(c => { changed[c] = 200; });
    territoryPopulationWeights(t, owner, changed, 1939, historicalPopulation);
    expect(britain.reduce((v, c) => v + (changed[c] ?? 0), 0)).toBeCloseTo(britishTotal, 8);
    expect(india.reduce((v, c) => v + (changed[c] ?? 0), 0)).toBeCloseTo(indianTotal, 8);
  });
  it('reserves zero for empty land and lifts countryside above the darkest heat band', () => {
    expect(populationHeat(0, 100)).toBe(0);
    expect(populationHeat(10, 100)).toBeGreaterThan(0.3);
    expect(populationHeat(100, 100)).toBe(1);
  });
});
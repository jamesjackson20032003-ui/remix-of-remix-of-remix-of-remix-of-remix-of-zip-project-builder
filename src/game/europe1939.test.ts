import { describe, expect, it } from "vitest";
import { COUNTRIES_1939, countryOwner1939 } from "./europe1939.data";
import { resolveLandSeams } from "./europe1939";
import { EUROPE_1939 } from "./scenarios";
import { createGame, spawnPlayer, tick, playerExpand } from "./state";
import { LAND, type Terrain } from "./terrain";

const name = (source: string, lon: number, lat: number) => COUNTRIES_1939[countryOwner1939(source, lon, lat)]?.name;

describe("1939 ownership", () => {
  it("fills narrow raster seams with neighboring land ownership", () => {
    const land = new Uint8Array([1, 1, 1, 1, 1]);
    const ownership = new Int16Array([2, -1, -1, 3, -1]);
    const resolved = new Uint8Array([1, 0, 0, 1, 1]);
    resolveLandSeams(land, ownership, resolved, 5, 1);
    expect([...ownership]).toEqual([2, 2, 3, 3, -1]);
    expect([...land]).toEqual([1, 1, 1, 1, 1]);
  });

  it("maps historical unions and colonies", () => {
    expect(name("Austria", 14.5, 47.5)).toBe("Germany");
    expect(name("Czechia", 15.5, 49.8)).toBe("Germany");
    expect(name("Slovakia", 19.5, 48.7)).toBe("Slovakia");
    expect(name("Libya", 17, 27)).toBe("Italy");
    expect(name("Moldova", 28.5, 47.2)).toBe("Romania");
    expect(name("Kosovo", 20.9, 42.6)).toBe("Yugoslavia");
    expect(name("Syria", 38, 35)).toBe("France");
    expect(name("Israel", 35, 31.5)).toBe("UK");
    expect(name("Lithuania", 23.9, 55.2)).toBe("Baltics");
    expect(name("Finland", 25, 68)).toBe("Finland");
    expect(name("Algeria", 2, 27)).toBe("France");
    expect(name("Iraq", 43, 33)).toBe("Iraq");
    expect(name("Cyprus", 33, 35)).toBe("UK");
    expect(name("Liechtenstein", 9.5, 47.1)).toBe("Liechtenstein");
  });
  it("draws interwar Poland from the historical border", () => {
    // Corridor and Poznań province
    expect(name("Poland", 17.8, 53.5)).toBe("Poland");
    expect(name("Poland", 16.9, 52.4)).toBe("Poland");
    // German Pomerania and Silesia west of the 1939 border
    expect(name("Poland", 14.6, 53.4)).toBe("Germany");
    expect(name("Poland", 15, 52)).toBe("Germany");
    // Kresy: Lwów, Wilno, Równe inside interwar Poland
    expect(name("Ukraine", 24.03, 49.84)).toBe("Poland");
    expect(name("Lithuania", 25.28, 54.68)).toBe("Poland");
    expect(name("Ukraine", 26.3, 50.6)).toBe("Poland");
    expect(name("Belarus", 25, 52)).toBe("Poland");
    // East of the Riga border is Soviet
    expect(name("Belarus", 27.6, 52.5)).toBe("USSR");
    expect(name("Ukraine", 28, 50)).toBe("USSR");
  });
  it("assigns East Prussia and Memel to Germany", () => {
    expect(name("Russia", 20.5, 54.4)).toBe("Germany");
    expect(name("Russia", 30, 60)).toBe("USSR");
    expect(name("Lithuania", 21.1, 55.7)).toBe("Germany");
    expect(name("Lithuania", 23.9, 55.2)).toBe("Baltics");
  });
});

describe("historical start state", () => {
  const terrain = (): Terrain => ({
    w: 4, h: 2, terrain: new Uint8Array(8).fill(LAND),
    waterDist: new Uint16Array(8), landDist: new Uint16Array(8),
    river: new Uint8Array(8), ford: new Uint8Array(8), riverWide: new Uint8Array(8),
    continent: new Int32Array(8), continents: [{ id: 0, size: 8 }],
    shore: new Uint8Array(8), landCount: 6,
    initialOwner: new Int16Array([0, 0, 1, -1, 0, 0, 1, -1]),
    playable: new Uint8Array([1, 1, 1, 0, 1, 1, 1, 0]),
  });
  it("claims countries at load, scales troops, and swaps the tapped country", () => {
    const t = terrain();
    const s = createGame(t, EUROPE_1939);
    expect(s.empires).toHaveLength(COUNTRIES_1939.length);
    expect(s.empires[0].troops).toBe(8);
    expect(s.empires[1].troops).toBe(4);
    tick(s);
    expect(s.tick).toBe(0);
    expect(spawnPlayer(s, 3)).toBe("Tap a country to choose it");
    expect(spawnPlayer(s, 2)).toBeNull();
    expect(s.empires[0].name).toBe("Italy");
    expect(s.owner[2]).toBe(0);
    expect(s.owner[0]).toBe(1);
    expect(t.initialOwner?.[2]).toBe(1);
    expect(s.empires.filter((e) => e.isPlayer)).toHaveLength(1);
    expect(createGame(t, EUROPE_1939).empires[0].name).toBe("Germany");
  });
  it("does not expand into background land", () => {
    const s = createGame(terrain(), EUROPE_1939);
    spawnPlayer(s, 2);
    s.empires.forEach((e) => { e.nextThink = 9999; });
    playerExpand(s, 1);
    for (let i = 0; i < 20; i++) tick(s);
    expect(s.owner[3]).toBe(-1);
    expect(s.owner[7]).toBe(-1);
  });
});
// Reference: the original full-raster multi-pass seam fill, kept here to prove the
// frontier version assigns exactly the same owners.
function referenceSeams(land: Uint8Array, ownership: Int16Array, resolved: Uint8Array, w: number) {
  const next: number[] = [];
  for (let pass = 0; pass < 2000; pass++) {
    next.length = 0;
    for (let i = 0; i < land.length; i++) {
      if (!land[i] || resolved[i]) continue;
      const x = i % w;
      const votes = new Map<number, number>();
      for (const m of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i >= w ? i - w : -1, i + w < land.length ? i + w : -1]) {
        if (m < 0 || !resolved[m]) continue;
        votes.set(ownership[m], (votes.get(ownership[m]) ?? 0) + 1);
      }
      let winner: number | undefined, best = 0;
      for (const [o, c] of votes) if (c > best) { winner = o; best = c; }
      if (winner !== undefined) next.push(i, winner);
    }
    if (!next.length) break;
    for (let i = 0; i < next.length; i += 2) { ownership[next[i]] = next[i + 1]; resolved[next[i]] = 1; }
  }
}

describe("fast seam fill", () => {
  it("matches the original full-raster fill on random rasters", () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
    for (let trial = 0; trial < 20; trial++) {
      const w = 37, h = 23, n = w * h;
      const land = new Uint8Array(n), own = new Int16Array(n).fill(-1), res = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        land[i] = rnd() < 0.8 ? 1 : 0;
        if (land[i] && rnd() < 0.05) { res[i] = 1; own[i] = rnd() < 0.1 ? -1 : Math.floor(rnd() * 4); }
      }
      const a = { land: land.slice(), own: own.slice(), res: res.slice() };
      referenceSeams(a.land, a.own, a.res, w);
      resolveLandSeams(land, own, res, w, h);
      expect([...own]).toEqual([...a.own]);
      expect([...res]).toEqual([...a.res]);
    }
  });
});

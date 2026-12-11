import { CONFIG } from '@/game/config';
import { SCENARIOS } from '@/game/scenarios';
import { customScenario, type CustomMapData } from '@/game/customMap';
import type { Demography } from '@/game/demographics';
import { tick, type GameState } from '@/game/state';
import type { Terrain } from '@/game/terrain';
import { applyAction } from './rules';
import { decode, encode } from './codec';

/**
 * Deterministic lockstep: every player runs the same simulation and only orders travel over the network.
 * A turn is "apply these orders, then advance this many ticks"; the host numbers turns and everyone runs them in order.
 */
export type Turn = { n: number; e: number; ticks: number; acts?: { c: number; a: unknown }[]; hash?: number };
export type Notice = { countryId: number; text: string };
/** Turns between world-hash checks (the host stamps the hash of the world before the turn runs). */
export const HASH_EVERY = 30;
const MAX_TICKS = 8;

type FixedDemo = Pick<Demography, 'biome' | 'roads' | 'urban'>;
type DemoPacket = { fixed?: FixedDemo; people: Float32Array; baseline: Float32Array; revision: number; impactRevision?: number; movements?: Demography['movements']; scars?: [number, { start: number; until: number; origin: number; attacker: number }][] };
type Keyframe = { kind: 'keyframe'; epoch: number; turn: number; rng: number; config: unknown; scenarioId: string; state: Record<string, unknown>; demo?: DemoPacket; terrain?: Terrain; map?: CustomMapData };

/** Small seeded generator (mulberry32) whose whole state is one number, so it travels inside a keyframe. */
export function createRng(seed: number) {
  let a = seed >>> 0;
  return {
    next: () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    get state() { return a; },
    set state(v: number) { a = v >>> 0; },
  };
}

const f64 = new DataView(new ArrayBuffer(8));
/** Cheap fingerprint of what players fight over: borders, troops and the random stream. */
export function worldHash(s: GameState, rng: number): number {
  let h = 0x811c9dc5;
  const mix = (v: number) => { h = Math.imul(h ^ v, 0x01000193) >>> 0; };
  mix(s.tick | 0); mix(rng | 0);
  const owner = s.owner;
  for (let c = 0; c < owner.length; c++) mix(owner[c] ?? 0);
  for (const e of s.empires) {
    f64.setFloat64(0, e.troops);
    mix(f64.getInt32(0)); mix(f64.getInt32(4)); mix(e.cells | 0);
  }
  return h;
}

const validTurn = (t: unknown): t is Turn => {
  const v = t as Turn | null;
  return !!v && typeof v === 'object' && Number.isSafeInteger(v.n) && v.n >= 0 && Number.isSafeInteger(v.e) && Number.isInteger(v.ticks) && v.ticks >= 0 && v.ticks <= MAX_TICKS
    && (v.acts === undefined || (Array.isArray(v.acts) && v.acts.length <= 64)) && (v.hash === undefined || Number.isSafeInteger(v.hash));
};

/** Holds turns that arrived early or out of order until the simulation reaches them. */
export class TurnInbox {
  private held = new Map<number, Turn>();
  add(turn: unknown, next: number, epoch: number) {
    if (!validTurn(turn) || turn.e < epoch || (turn.e === epoch && turn.n < next) || this.held.size > 5000) return;
    const old = this.held.get(turn.n);
    if (!old || turn.e >= old.e) this.held.set(turn.n, turn);
  }
  /** The turn to run now, if it has arrived. */
  take(next: number, epoch: number): Turn | undefined {
    const turn = this.held.get(next);
    if (!turn || turn.e !== epoch) return undefined;
    this.held.delete(next);
    return turn;
  }
  /** Drops everything a freshly loaded keyframe has made obsolete. */
  prune(next: number, epoch: number) {
    for (const [n, t] of this.held) if (t.e < epoch || (t.e === epoch && n < next)) this.held.delete(n);
  }
  /** True when later turns are waiting but the next one never arrived. */
  gap(next: number, epoch: number): boolean {
    if (this.held.has(next)) return false;
    for (const t of this.held.values()) if (t.e === epoch && t.n > next) return true;
    return false;
  }
  /** True when the host has moved on to a keyframe this player has not loaded. */
  ahead(epoch: number): boolean {
    for (const t of this.held.values()) if (t.e > epoch) return true;
    return false;
  }
  clear() { this.held.clear(); }
  get size() { return this.held.size; }
}

function packDemo(d: Demography, withFixed: boolean): DemoPacket {
  return {
    // Biomes, roads and towns are set once per match, so they only travel together with the map.
    ...(withFixed ? { fixed: { biome: d.biome, ...(d.roads ? { roads: d.roads } : {}), ...(d.urban ? { urban: d.urban } : {}) } } : {}),
    people: Float32Array.from(d.people), baseline: Float32Array.from(d.baseline), revision: d.revision,
    ...(d.impactRevision === undefined ? {} : { impactRevision: d.impactRevision }),
    ...(d.movements ? { movements: d.movements } : {}),
    ...(d.devastation ? { scars: [...d.devastation].map(([c, v]) => [c, { start: v.start, until: v.until, origin: v.origin, attacker: v.attacker.id }] as [number, { start: number; until: number; origin: number; attacker: number }]) } : {}),
  };
}

/** One player's copy of the shared simulation. The same class runs for the host and for every guest. */
export class LockstepSim {
  game: GameState | null = null;
  /** Number of the next turn to run. */
  turn = 0;
  /** Identifies the keyframe this copy was loaded from; turns from another keyframe never run. */
  epoch = 0;
  private rng = createRng(1);
  private scenarioId = '';
  private map: CustomMapData | undefined;

  init(state: Omit<GameState, 'sc'>, scenarioId: string, map: CustomMapData | undefined, config: unknown, seed: number) {
    const sc = map ? customScenario(map) : SCENARIOS.find(s => s.id === scenarioId);
    if (!sc) throw new Error('Map unavailable');
    if (config && typeof config === 'object') Object.assign(CONFIG, config);
    this.game = { ...state, sc } as GameState;
    this.scenarioId = scenarioId; this.map = map;
    this.rng.state = seed; this.turn = 0;
  }

  /** Runs sim code with the shared random stream in place of Math.random. */
  private seeded<T>(fn: () => T): T {
    const original = Math.random;
    Math.random = this.rng.next;
    try { return fn(); } finally { Math.random = original; }
  }
  /** A host-side change outside the turn stream (starting the match); always follow it with a keyframe. */
  mutate(fn: (game: GameState) => void) { const g = this.game; if (g) this.seeded(() => fn(g)); }
  hash(): number { return this.game ? worldHash(this.game, this.rng.state) : 0; }

  run(turn: Turn): Notice[] {
    const g = this.game, notices: Notice[] = [];
    if (!g) return notices;
    this.seeded(() => {
      for (const act of turn.acts ?? []) if (Number.isInteger(act?.c)) notices.push({ countryId: act.c, text: applyAction(g, act.c, act.a) });
      for (let i = 0; i < turn.ticks; i++) tick(g);
    });
    this.turn = turn.n + 1;
    return notices;
  }

  /**
   * Packs the whole world. The host then loads its own packet, so every player continues from
   * byte-identical data (same rounding, same rebuilt caches) rather than from "almost" the same world.
   */
  keyframe(withTerrain: boolean, epoch: number): Uint8Array {
    const g = this.game;
    if (!g) throw new Error('No world to share');
    const { t, sc: _sc, stamp: _stamp, stampN: _stampN, demography, ...state } = g;
    const packet: Keyframe = {
      kind: 'keyframe', epoch, turn: this.turn, rng: this.rng.state, config: CONFIG, scenarioId: this.scenarioId, state,
      ...(demography ? { demo: packDemo(demography, withTerrain) } : {}),
      ...(withTerrain ? { terrain: t, ...(this.map ? { map: this.map } : {}) } : {}),
    };
    const bytes = encode(packet);
    this.adopt(decode<Keyframe>(bytes), true);
    return bytes;
  }

  /** Loads a keyframe from the host. 'terrain' means the map itself is still missing here. */
  load(bytes: Uint8Array): 'loaded' | 'terrain' | 'stale' | 'invalid' {
    let packet: Keyframe;
    try { packet = decode<Keyframe>(bytes); } catch { return 'invalid'; }
    if (packet?.kind !== 'keyframe' || !Number.isSafeInteger(packet.epoch) || !Number.isSafeInteger(packet.turn) || !packet.state) return 'invalid';
    if (packet.epoch <= this.epoch) return 'stale';
    return this.adopt(packet, false);
  }

  private adopt(packet: Keyframe, own: boolean): 'loaded' | 'terrain' {
    const old = this.game;
    const sameMap = !!old && packet.scenarioId === this.scenarioId;
    const t = own ? old?.t : packet.terrain ?? (sameMap ? old?.t : undefined);
    const owner = packet.state['owner'];
    if (!t || !ArrayBuffer.isView(owner) || (owner as Int16Array).length !== t.w * t.h) return 'terrain';
    const map = own ? this.map : packet.map ?? (sameMap ? this.map : undefined);
    const sc = map ? customScenario(map) : SCENARIOS.find(s => s.id === packet.scenarioId);
    if (!sc) throw new Error('Map unavailable');
    if (packet.config && typeof packet.config === 'object') Object.assign(CONFIG, packet.config);
    const n = t.w * t.h;
    // A fresh object, so every per-world cache inside the game modules starts empty on all players alike.
    const game = { ...packet.state, t, sc, stamp: new Int32Array(n), stampN: 0 } as unknown as GameState;
    if (packet.demo) {
      const d = packet.demo, fixed: FixedDemo | undefined = d.fixed ?? (old && old.t === t ? old.demography : undefined);
      if (!fixed) return 'terrain';
      game.demography = {
        biome: fixed.biome, people: Float64Array.from(d.people), baseline: Float64Array.from(d.baseline), revision: d.revision,
        ...(fixed.roads ? { roads: fixed.roads } : {}), ...(fixed.urban ? { urban: fixed.urban } : {}),
        ...(d.movements ? { movements: d.movements } : {}),
        ...(d.impactRevision === undefined ? {} : { impactRevision: d.impactRevision }),
        ...(d.scars ? { devastation: new Map(d.scars.flatMap(([c, v]) => { const attacker = game.empires[v.attacker]; return attacker ? [[c, { start: v.start, until: v.until, origin: v.origin, attacker }] as const] : []; })) } : {}),
      };
    }
    this.game = game;
    this.scenarioId = packet.scenarioId; this.map = map;
    this.rng.state = packet.rng; this.turn = packet.turn; this.epoch = packet.epoch;
    return 'loaded';
  }

  get customMap() { return this.map; }
}

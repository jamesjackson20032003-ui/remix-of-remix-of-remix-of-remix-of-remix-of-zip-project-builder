import type { CustomMapData } from '@/game/customMap';
import type { GameState } from '@/game/state';
import { decode, encode } from './codec';
import { LockstepSim, type Notice } from './lockstep';
import { SnapshotReader, SnapshotWriter, type Snapshot } from './snapshots';

/**
 * Host-authoritative synchronization:
 * - Only the host executes `tick()` and stamps the authoritative clock (`serverTick`, `serverTime`, `speed`).
 * - Each authoritative step emits a compact binary delta (only modified grid cells + state metadata).
 * - Guests never run local `tick()` timers; they apply deltas strictly in sequence and snap via keyframe on large gaps.
 */
export type SyncStatus = 'synced' | 'catching-up' | 'resyncing';

export type SyncStats = {
  role: 'host' | 'guest';
  serverTick: number;
  clientTick: number;
  ticksBehind: number;
  timeOffsetMs: number;
  packetsReceived: number;
  gameSpeed: number;
  status: SyncStatus;
};

export type DeltaPacket = {
  kind: 'delta';
  epoch: number;
  seq: number;
  base: number;
  serverTick: number;
  serverTime: number;
  speed: number;
  snapshot: Snapshot;
  notices?: Notice[];
};

const DELTA_HISTORY = 300;
const MAX_PENDING_DELTAS = 128;
const MAX_GAP_BEFORE_KEYFRAME = 64;

function validDelta(value: unknown): value is DeltaPacket {
  const p = value as DeltaPacket | null;
  return !!p && typeof p === 'object' && p.kind === 'delta'
    && Number.isSafeInteger(p.epoch) && p.epoch >= 0
    && Number.isSafeInteger(p.seq) && p.seq > 0
    && Number.isSafeInteger(p.base) && p.base >= 0
    && Number.isSafeInteger(p.serverTick) && p.serverTick >= 0
    && Number.isFinite(p.serverTime) && Number.isFinite(p.speed)
    && !!p.snapshot && p.snapshot.kind === 'snapshot';
}

/** Authoritative host simulation and compact delta broadcaster. */
export class AuthoritativeHost {
  readonly sim = new LockstepSim();
  private writer = new SnapshotWriter();
  private history: { seq: number; epoch: number; bytes: Uint8Array }[] = [];
  private packetsSent = 0;
  private lastSpeed = 1;

  get game(): GameState | null { return this.sim.game; }
  get epoch(): number { return this.sim.epoch; }
  get customMap(): CustomMapData | undefined { return this.sim.customMap; }

  init(state: Omit<GameState, 'sc'>, scenarioId: string, map: CustomMapData | undefined, config: unknown, seed: number) {
    this.sim.init(state, scenarioId, map, config, seed);
    this.resetDeltaStream();
  }

  /** Promotes an up-to-date guest into the new authoritative host during host migration. */
  adoptFromGuest(guest: AuthoritativeGuest): Uint8Array {
    if (!guest.game) throw new Error('No world to host');
    const bytes = guest.sim.keyframe(false, Math.max(Date.now(), guest.epoch + 1));
    // Load into host sim via the same keyframe so host and guests share the exact baseline.
    const loaded = this.sim.load(bytes);
    if (loaded === 'terrain') {
      const full = guest.sim.keyframe(true, Math.max(Date.now(), guest.epoch + 2));
      this.sim.load(full);
      this.resetDeltaStream();
      return full;
    }
    this.resetDeltaStream();
    return bytes;
  }

  mutate(fn: (game: GameState) => void) { this.sim.mutate(fn); }

  /** Emits a full keyframe and resets the delta baseline to seq = 1 so the next delta is minimal. */
  emitKeyframe(withTerrain: boolean, epoch = Math.max(Date.now(), this.sim.epoch + 1)): Uint8Array {
    const bytes = this.sim.keyframe(withTerrain, epoch);
    this.resetDeltaStream();
    return bytes;
  }

  private resetDeltaStream() {
    this.writer = new SnapshotWriter();
    this.history = [];
    if (this.sim.game) this.writer.next(this.sim.game, true); // primes baseline at seq = 1
  }

  /** Applies validated player actions, advances authoritative simulation by `ticks`, and encodes a delta packet. */
  step(ticks: number, acts: { c: number; a: unknown }[], speed: number, now = Date.now()): { packet: DeltaPacket; bytes: Uint8Array; notices: Notice[] } | null {
    const game = this.sim.game;
    if (!game) return null;
    this.lastSpeed = speed;
    const notices = this.sim.run({ n: this.sim.turn, e: this.sim.epoch, ticks, ...(acts.length ? { acts } : {}) });
    const snapshot = this.writer.next(game, false);
    const packet: DeltaPacket = {
      kind: 'delta',
      epoch: this.sim.epoch,
      seq: snapshot.seq,
      base: snapshot.base,
      serverTick: game.tick,
      serverTime: now,
      speed,
      snapshot,
      ...(notices.length ? { notices } : {}),
    };
    const bytes = encode(packet);
    this.history.push({ seq: packet.seq, epoch: packet.epoch, bytes });
    if (this.history.length > DELTA_HISTORY) this.history.shift();
    this.packetsSent++;
    return { packet, bytes, notices };
  }

  /** Returns recent encoded deltas from `fromSeq` onward for the current epoch, or null if a keyframe is needed. */
  replayFrom(fromSeq: number, epoch = this.sim.epoch): Uint8Array[] | null {
    if (!Number.isSafeInteger(fromSeq) || fromSeq < 2) return null;
    const first = this.history[0];
    if (!first || first.epoch !== epoch || fromSeq < first.seq) return null;
    return this.history.filter(h => h.epoch === epoch && h.seq >= fromSeq).map(h => h.bytes);
  }

  stats(): SyncStats {
    const tick = this.sim.game?.tick ?? 0;
    return {
      role: 'host',
      serverTick: tick,
      clientTick: tick,
      ticksBehind: 0,
      timeOffsetMs: 0,
      packetsReceived: this.packetsSent,
      gameSpeed: this.lastSpeed,
      status: 'synced',
    };
  }
}

export type GuestDeltaResult = {
  applied: number;
  notices: Notice[];
  needResync: boolean;
  gapFrom: number | null;
};

/** Pure authoritative state receiver for guest clients: never runs `tick()` locally. */
export class AuthoritativeGuest {
  readonly sim = new LockstepSim();
  private reader = new SnapshotReader();
  private pending = new Map<number, DeltaPacket>();
  private serverTick = 0;
  private timeOffsetMs = 0;
  private packetsReceived = 0;
  private gameSpeed = 1;
  private status: SyncStatus = 'synced';

  get game(): GameState | null { return this.sim.game; }
  get epoch(): number { return this.sim.epoch; }
  get customMap(): CustomMapData | undefined { return this.sim.customMap; }
  get expectedSeq(): number { return this.reader.currentSeq + 1; }
  get hasGap(): boolean { return this.pending.size > 0; }

  loadKeyframe(bytes: Uint8Array): 'loaded' | 'terrain' | 'stale' | 'invalid' {
    const result = this.sim.load(bytes);
    if (result !== 'loaded' || !this.sim.game) return result;
    this.reader.seed(this.sim.game, 1);
    this.pending.clear();
    this.serverTick = this.sim.game.tick;
    this.packetsReceived++;
    this.status = 'synced';
    return 'loaded';
  }

  /** Applies an authoritative delta packet strictly in sequence; buffers out-of-order arrivals or requests catch-up. */
  receiveDelta(bytes: Uint8Array, now = Date.now()): GuestDeltaResult {
    let packet: DeltaPacket;
    try { packet = decode<DeltaPacket>(bytes); } catch { return { applied: 0, notices: [], needResync: false, gapFrom: null }; }
    if (!validDelta(packet)) return { applied: 0, notices: [], needResync: false, gapFrom: null };
    if (!this.sim.game) { this.status = 'resyncing'; return { applied: 0, notices: [], needResync: true, gapFrom: null }; }
    if (packet.epoch < this.sim.epoch) return { applied: 0, notices: [], needResync: false, gapFrom: null };
    if (packet.epoch > this.sim.epoch) {
      this.status = 'resyncing';
      return { applied: 0, notices: [], needResync: true, gapFrom: null };
    }

    this.packetsReceived++;
    if (packet.serverTick > this.serverTick) this.serverTick = packet.serverTick;
    this.gameSpeed = packet.speed;
    this.timeOffsetMs = Math.round(now - packet.serverTime);

    if (packet.seq <= this.reader.currentSeq) {
      return { applied: 0, notices: [], needResync: false, gapFrom: null };
    }

    if (packet.base > this.reader.currentSeq) {
      if (packet.base - this.reader.currentSeq > MAX_GAP_BEFORE_KEYFRAME) {
        this.pending.clear();
        this.status = 'resyncing';
        return { applied: 0, notices: [], needResync: true, gapFrom: null };
      }
      if (this.pending.size < MAX_PENDING_DELTAS) this.pending.set(packet.seq, packet);
      this.status = 'catching-up';
      return { applied: 0, notices: [], needResync: false, gapFrom: this.reader.currentSeq + 1 };
    }

    // Apply this packet and drain any buffered consecutive deltas.
    this.pending.set(packet.seq, packet);
    let applied = 0;
    const notices: Notice[] = [];
    while (true) {
      const next = this.pending.get(this.reader.currentSeq + 1);
      if (!next) break;
      this.pending.delete(next.seq);
      const state = this.reader.apply(next.snapshot);
      if (!state) {
        this.pending.clear();
        this.status = 'resyncing';
        return { applied, notices, needResync: true, gapFrom: null };
      }
      Object.assign(this.sim.game, state);
      if (next.notices?.length) notices.push(...next.notices);
      applied++;
    }
    this.status = this.pending.size > 0 ? 'catching-up' : 'synced';
    return { applied, notices, needResync: false, gapFrom: this.pending.size > 0 ? this.reader.currentSeq + 1 : null };
  }

  stats(): SyncStats {
    const clientTick = this.sim.game?.tick ?? 0;
    const serverTick = Math.max(this.serverTick, clientTick);
    return {
      role: 'guest',
      serverTick,
      clientTick,
      ticksBehind: Math.max(0, serverTick - clientTick),
      timeOffsetMs: this.timeOffsetMs,
      packetsReceived: this.packetsReceived,
      gameSpeed: this.gameSpeed,
      status: this.status,
    };
  }
}
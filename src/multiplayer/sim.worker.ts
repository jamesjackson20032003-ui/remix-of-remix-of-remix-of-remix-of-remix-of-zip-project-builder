import { CONFIG } from '@/game/config';
import { syncGarrisons } from '@/game/tokens';
import { startWorld } from './rules';
import { SnapshotWriter, type Snapshot } from './snapshots';
import { AuthoritativeGuest, AuthoritativeHost } from './sync';

// Host-authoritative simulation: only the host runs tick() and emits compact binary deltas stamped with
// the authoritative serverTick/serverTime/speed. Guests never run tick() locally; they apply deltas strictly on arrival.
const authHost = new AuthoritativeHost();
const authGuest = new AuthoritativeGuest();
const writer = new SnapshotWriter();
const KEYFRAME_GAP_MS = 2500;

let host = false, playing = false, speed = 1, tickAccum = 0;
let queue: { c: number; a: unknown }[] = [];
let lastKeyframe = -Infinity, keyframeWanted: null | 'plain' | 'terrain' = null;
let dirty = false, lastPublish = 0, lastSyncPost = 0, fullNext = true, terrainNext = false, screenHasMap = false;
let awaiting = 0, gapSince = 0, lastGapAsk = 0;
let timer: ReturnType<typeof setInterval> | undefined;
let lastStep = performance.now();
let lastDelta = 0, screenSeq = 0, lastGarrison = 0;
let hostSnapshot: Snapshot | null = null;
const BEAT_MS = 1000 / CONFIG.ticksPerSec;
// Loop and screen mirror run near 60 Hz; tickAccum keeps sim pace tied to BEAT_MS, so only latency drops.
const LOOP_MS = 16, PUBLISH_MS = 16;
const BROADCAST_MS = 50;
const MAX_TICKS_PER_STEP = 2;
/** Huge grids broadcast a little less often (50 ms → 75 ms at 1M cells) so diffing and gzip never back up. */
export const broadcastMs = (cells: number) => BROADCAST_MS + Math.round(25 * Math.min(1, Math.max(0, (cells - 250_000) / 750_000)));
const MAX_BACKLOG = 4;

const post = (message: unknown, transfer: Transferable[] = []) => self.postMessage(message, { transfer });
const fail = (error: unknown, fallback: string) => post({ kind: 'error', text: error instanceof Error ? error.message : fallback });
const activeGame = () => (host ? authHost.game : authGuest.game);
const activeCustomMap = () => (host ? authHost.customMap : authGuest.customMap);

function publishSync(force = false) {
  const now = performance.now();
  if (!force && now - lastSyncPost < 400) return;
  lastSyncPost = now;
  post({ kind: 'sync', stats: host ? authHost.stats() : authGuest.stats() });
}

function patchBuffers(snapshot: Snapshot): Transferable[] {
  const out = new Set<ArrayBuffer>();
  for (const p of Object.values(snapshot.patches)) {
    if (p.indices.buffer instanceof ArrayBuffer) out.add(p.indices.buffer);
    const v = p.values as Uint8Array;
    if (ArrayBuffer.isView(v) && v.buffer instanceof ArrayBuffer) out.add(v.buffer);
  }
  return [...out];
}
/** Sends the screen thread what changed; nothing here goes over the network. */
function publish(force = false) {
  const game = activeGame();
  if (!game || (!dirty && !fullNext)) return;
  const now = performance.now();
  if (!force && !fullNext && now - lastPublish < PUBLISH_MS) return;
  // Reuse the network diff on the host; full refreshes alone need a separate whole-state snapshot.
  const reused = host && !fullNext;
  const source = reused ? hostSnapshot : writer.next(game, fullNext);
  if (!source) return;
  // Rebuild derived border units here, not in the React message handler on the drawing thread.
  if (game.tokens && (fullNext || now - lastGarrison >= 400)) {
    syncGarrisons(game, game.tokens);
    lastGarrison = now;
  }
  const snapshot: Snapshot = { ...source, seq: screenSeq + 1, base: fullNext ? 0 : screenSeq,
    ...(game.tokens ? { screenTokens: { garrisons: game.tokens.garrisons, guards: game.tokens.guards } } : {}) };
  screenSeq++;
  hostSnapshot = null;
  if (terrainNext) { snapshot.terrain = game.t; const map = activeCustomMap(); if (map) snapshot.map = map; }
  // Fresh patch arrays are owned by this frame alone, so they move to the screen thread without copying.
  post({ kind: 'frame', snapshot }, reused || fullNext ? [] : patchBuffers(snapshot));
  if (terrainNext) screenHasMap = true;
  dirty = false; fullNext = false; terrainNext = false; lastPublish = now;
  publishSync(force);
}

function emitKeyframe(terrain: boolean) {
  if (!authHost.game) return;
  const bytes = authHost.emitKeyframe(terrain);
  lastKeyframe = performance.now(); keyframeWanted = null;
  fullNext = true;
  post({ kind: 'keyframe', bytes, terrain }, [bytes.buffer]);
  publish(true);
}
function wantKeyframe(terrain: boolean) {
  if (terrain || !keyframeWanted) keyframeWanted = terrain ? 'terrain' : 'plain';
  if (performance.now() - lastKeyframe >= KEYFRAME_GAP_MS) emitKeyframe(keyframeWanted === 'terrain');
}

function emitDelta(ticks: number) {
  const acts = queue;
  queue = [];
  const result = authHost.step(ticks, acts, speed);
  if (!result) return;
  for (const notice of result.notices) post({ kind: 'notice', ...notice });
  const copy = result.bytes.slice();
  post({ kind: 'delta', bytes: copy }, [copy.buffer]);
  hostSnapshot = result.packet.snapshot;
  dirty = true;
  // Publish every reused diff before another step can replace it; screen sequencing is independent of keyframes.
  publish(true);
}

function askResync(terrain: boolean) {
  awaiting = performance.now();
  post({ kind: 'resync', terrain });
  publishSync(true);
}

function step() {
  const now = performance.now();
  // Host: authoritative simulation clock paced by wall time; guests never tick locally.
  const beats = Math.max(0, (now - lastStep) / BEAT_MS);
  lastStep = now;
  if (host) {
    if (authHost.game && playing) {
      // Overload slows the authoritative clock rather than producing a huge blocking turn.
      tickAccum = Math.min(MAX_BACKLOG, tickAccum + speed * beats);
      const ticks = Math.min(MAX_TICKS_PER_STEP, Math.floor(tickAccum));
      if (ticks > 0 && now - lastDelta >= broadcastMs(authHost.game.owner?.length ?? 0)) {
        tickAccum -= ticks;
        lastDelta = now;
        emitDelta(ticks);
      }
    }
    if (keyframeWanted && now - lastKeyframe >= KEYFRAME_GAP_MS) emitKeyframe(keyframeWanted === 'terrain');
    publish();
    return;
  }
  // Guest watchdog: never advances simulation; only requests missing deltas or a keyframe if a gap stalls.
  if (awaiting) { if (now - awaiting > 3500) askResync(!authGuest.game); return; }
  if (!authGuest.game) return;
  if (authGuest.hasGap) {
    gapSince ||= now;
    if (now - gapSince > 3000) { gapSince = 0; askResync(false); }
    else if (now - gapSince > 80 && now - lastGapAsk > 300) { lastGapAsk = now; post({ kind: 'gap', from: authGuest.expectedSeq }); }
  } else gapSince = 0;
  publish();
}
/** A single bad step must not end the match: guests resync from the host, the host retries next beat; only repeated failures stop. */
let failures = 0, lastFailure = 0;
function recover(error: unknown) {
  console.error('[multiplayer] step failed', error);
  const now = performance.now();
  failures = now - lastFailure > 10000 ? 1 : failures + 1;
  lastFailure = now;
  if (failures > 5) { playing = false; fail(error, 'Simulation stopped'); return; }
  if (!host) askResync(!authGuest.game);
}
function ensureTimer() {
  if (timer) return;
  timer = setInterval(() => { try { step(); } catch (error) { recover(error); } }, LOOP_MS);
}
ensureTimer();

self.onmessage = (event: MessageEvent) => {
  const message = event.data;
  try {
    if (message.kind === 'init') {
      const seed = crypto.getRandomValues(new Uint32Array(1))[0] ?? 1;
      authHost.init(message.state, message.scenarioId, message.map, message.config, seed);
      host = true; awaiting = 0; queue = []; tickAccum = 0; screenHasMap = true;
      lastStep = performance.now();
      emitKeyframe(true);
    } else if (message.kind === 'role') {
      // A promoted guest takes over as the authoritative host from its latest synced world.
      if (!authGuest.game || host) return;
      host = true; awaiting = 0; queue = []; tickAccum = 0;
      lastStep = performance.now();
      const bytes = authHost.adoptFromGuest(authGuest);
      lastKeyframe = performance.now(); keyframeWanted = null;
      fullNext = true;
      post({ kind: 'keyframe', bytes, terrain: false }, [bytes.buffer]);
      publish(true);
    } else if (message.kind === 'start' && host) {
      authHost.mutate(game => startWorld(game, message.ids, message.rules));
      emitKeyframe(false);
    } else if (message.kind === 'players' && host && Array.isArray(message.ids)) {
      // Late joiners and defeated players re-picking countries: only the human-controlled set changes.
      const ids: number[] = message.ids.filter((n: unknown) => Number.isInteger(n));
      authHost.mutate(game => { for (const e of game.empires) e.isPlayer = ids.includes(e.id); });
      emitKeyframe(false);
    } else if (message.kind === 'play') {
      playing = message.playing === true;
      speed = [1, 1.5, 2].includes(message.speed) ? message.speed : 1;
      lastStep = performance.now();
      if (!playing) tickAccum = 0;
      publishSync(true);
    } else if (message.kind === 'keyframe' && host) {
      wantKeyframe(message.terrain === true);
    } else if (message.kind === 'action' && host && authHost.game) {
      if (!playing || !Number.isInteger(message.countryId)) { post({ kind: 'notice', countryId: message.countryId, text: 'Order unavailable' }); return; }
      // Orders apply immediately on the authoritative host and broadcast in a zero-tick delta.
      queue.push({ c: message.countryId, a: message.action });
      emitDelta(0);
      publish();
    } else if (message.kind === 'replay' && host) {
      const packets = authHost.replayFrom(Number(message.from));
      if (packets && packets.length) {
        for (const bytes of packets) {
          const copy = bytes.slice();
          post({ kind: 'delta', recipient: message.recipient, bytes: copy }, [copy.buffer]);
        }
      } else wantKeyframe(false);
    } else if (message.kind === 'delta' && !host) {
      if (!(message.bytes instanceof Uint8Array)) return;
      const res = authGuest.receiveDelta(message.bytes);
      for (const notice of res.notices) post({ kind: 'notice', ...notice });
      if (res.applied > 0) { dirty = true; gapSince = 0; publish(); }
      if (res.needResync) askResync(!authGuest.game);
      else if (res.gapFrom !== null && performance.now() - lastGapAsk > 200) {
        lastGapAsk = performance.now();
        post({ kind: 'gap', from: res.gapFrom });
      }
      publishSync();
    } else if (message.kind === 'load' && !host) {
      const result = authGuest.loadKeyframe(message.bytes);
      if (result === 'terrain') { askResync(true); return; }
      if (result !== 'loaded') return;
      awaiting = 0; gapSince = 0;
      fullNext = true; terrainNext = !screenHasMap;
      publish(true);
    } else if (message.kind === 'refresh') {
      fullNext = true; terrainNext = message.terrain === true;
      publish(true);
    }
  } catch (error) {
    if (message?.kind === 'init' && !activeGame()) fail(error, 'Multiplayer unavailable'); else recover(error);
  }
};

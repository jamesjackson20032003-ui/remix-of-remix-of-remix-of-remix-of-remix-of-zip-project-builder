import { CONFIG } from './config';
import { customScenario, type CustomMapData } from './customMap';
import { flowStep, flowStepsPerSecond, type FlowPace } from './flow';
import { scenarioById } from './scenarios';
import { tick, type GameState } from './state';
import { SnapshotWriter } from '@/multiplayer/snapshots';

type InitMessage = {
  kind: 'init';
  epoch: number;
  /** `t` is omitted on warm restarts of the same world: terrain never changes during play. */
  state: Omit<GameState, 'sc' | 'stamp' | 'stampN' | 't'> & { t?: GameState['t'] };
  scenarioId: string;
  map?: CustomMapData;
};
type PlayMessage = { kind: 'play'; playing: boolean; speed: number; pace: FlowPace };
type SuspendMessage = { kind: 'suspend' };
export type SoloWorkerRequest = InitMessage | PlayMessage | SuspendMessage;

let game: GameState | null = null;
let keptScenario: { id: string; sc: GameState['sc'] } | null = null;
let writer = new SnapshotWriter(true, true);
let playing = false, suspended = false, speed = 1, pace: FlowPace = 'Steady', epoch = 0;
let tickAccum = 0, flowTime = 0, dirty = false;
let last = performance.now(), lastDemography = 0;
// Game time owed across an order hand-over, so a tap never costs the clock a day.
let carry = 0, suspendAt = 0;
const LOOP_MS = 16;
const MAX_TICKS = 2;
const MAX_BACKLOG = 4;

function publish() {
  if (!game || !dirty) return;
  const now = performance.now();
  // Population grids are large and visually slow-moving; batch their patches instead of cloning
  // millions of changing Float64 values into the display thread on every game day.
  const withDemography = lastDemography === 0 || now - lastDemography >= 500;
  const snapshot = writer.next(game, false, withDemography);
  if (withDemography) lastDemography = now;
  self.postMessage({ kind: 'frame', epoch, snapshot });
  // The screen owns its dirty set after delivery; do not retain an ever-growing frontier here.
  game.flow.dirty.clear();
  dirty = false;
}

function step() {
  const now = performance.now();
  const elapsed = Math.min(250, Math.max(0, now - last));
  last = now;
  if (!game || !playing || suspended || game.phase !== 'play') { tickAccum = 0; flowTime = 0; return; }
  tickAccum = Math.min(MAX_BACKLOG, tickAccum + elapsed / 1000 * CONFIG.ticksPerSec * speed);
  const days = Math.min(MAX_TICKS, Math.floor(tickAccum));
  if (days > 0) {
    tickAccum -= days;
    for (let i = 0; i < days && game.phase === 'play'; i++) tick(game);
    dirty = true;
  }
  if (game.combatMode === 'flow' && game.phase === 'play') {
    flowTime = Math.min(MAX_BACKLOG, flowTime + elapsed / 1000 * flowStepsPerSecond(pace, speed));
    let steps = 0;
    while (flowTime >= 1 && steps++ < 2 && game.phase === 'play') {
      flowStep(game, Math.random, CONFIG.maxFlipsPerFrame);
      flowTime--;
      dirty = true;
    }
  } else flowTime = 0;
  publish();
}

setInterval(() => {
  try { step(); }
  catch (error) {
    playing = false;
    self.postMessage({ kind: 'error', text: error instanceof Error ? error.message : 'Background simulation stopped' });
  }
}, LOOP_MS);

self.onmessage = (event: MessageEvent<SoloWorkerRequest>) => {
  const message = event.data;
  try {
    if (message.kind === 'init') { const i0 = performance.now(); console.log('PROBE init start, since suspend', (i0 - last).toFixed(0));
      const warm = !message.state.t && game && keptScenario?.id === message.scenarioId;
      const sc = warm ? keptScenario!.sc : message.map ? customScenario(message.map) : scenarioById(message.scenarioId);
      const t = message.state.t ?? (warm ? game!.t : undefined);
      if (!sc || !t) throw new Error('Map unavailable');
      keptScenario = { id: message.scenarioId, sc };
      const state = { ...message.state, t };
      game = {
        ...state,
        sc,
        stamp: new Int32Array(state.t.w * state.t.h),
        stampN: 0,
      } as GameState;
      epoch = message.epoch;
      playing = false; suspended = false;
      tickAccum = 0; flowTime = 0; last = performance.now();
      if (warm) {
        // The screen sent this exact world, so nothing is echoed back: only the delta baseline moves.
        writer.rebase(game); game.flow.dirty.clear(); dirty = false; lastDemography = last; console.log('PROBE warm init', (performance.now() - i0).toFixed(0));
      } else {
        writer = new SnapshotWriter(true, true);
        dirty = true; lastDemography = 0; carry = 0; suspendAt = 0;
        publish();
      }
      return;
    }
    if (message.kind === 'suspend') {
      last = performance.now();
      if (playing && !suspended) { carry = tickAccum; suspendAt = last; }
      suspended = true; playing = false; tickAccum = 0; flowTime = 0;
      return;
    }
    if (suspended) return;
    playing = message.playing === true;
    speed = [0.5, 1, 2, 4, 8].includes(message.speed) ? message.speed : 1;
    pace = Object.hasOwn(CONFIG.flowPaces, message.pace) ? message.pace : 'Steady';
    last = performance.now();
    tickAccum = playing && suspendAt ? Math.min(MAX_BACKLOG, carry + Math.min(250, last - suspendAt) / 1000 * CONFIG.ticksPerSec * speed) : 0;
    console.log('PROBE play', playing, tickAccum.toFixed(2), carry.toFixed(2)); carry = 0; suspendAt = 0; flowTime = 0;
  } catch (error) {
    playing = false;
    self.postMessage({ kind: 'error', text: error instanceof Error ? error.message : 'Background simulation unavailable' });
  }
};

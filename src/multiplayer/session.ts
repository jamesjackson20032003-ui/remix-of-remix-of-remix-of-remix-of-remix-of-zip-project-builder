import type { GameState } from '@/game/state';
import type { Action } from './rules';
import type { SyncStats } from './sync';

/** What the main game screen needs to show an online match: the shared world and how to send orders. */
export type OnlineSession = {
  world: GameState;
  /** The local player's country in the shared world. */
  me: number;
  host: boolean;
  /** Increases every time a new world update arrives. */
  revision: () => number;
  /** Increases only when an update replaced the whole map (keyframes); otherwise changed cells arrive in `world.flow.dirty`. */
  fullRevision?: () => number;
  send: (action: Action) => void;
  leave: () => void;
  code: string;
  playerCount: number;
  /** Opens the roster, chat and invite panel. */
  openHub: () => void;
  /** Live authoritative synchronization metrics for diagnostics. */
  syncStats?: () => SyncStats;
};

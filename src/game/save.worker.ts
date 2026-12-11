// Packs and stores a saved game off the display thread, so a save never drops a frame.
import { encode } from '@/multiplayer/codec';
import { writeSave, type SaveMeta } from './saveStore';
import type { CustomMapData } from './customMap';

export type SaveRequest = { seq: number; meta: SaveMeta; state: unknown; map?: CustomMapData };
export type SaveReply = { seq: number; error?: string };

self.onmessage = async (event: MessageEvent<SaveRequest>) => {
  const { seq, meta, state, map } = event.data;
  try {
    await writeSave(meta, { id: meta.id, bytes: encode(state), ...(map ? { map } : {}) });
    self.postMessage({ seq } satisfies SaveReply);
  } catch (error) {
    self.postMessage({ seq, error: error instanceof Error ? error.message : 'Save failed' } satisfies SaveReply);
  }
};

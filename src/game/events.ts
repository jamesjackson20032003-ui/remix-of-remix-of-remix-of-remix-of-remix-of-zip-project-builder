import type { GameState } from "./state";
import { isAllied, hasDefensivePact, realmOf } from "./state";

export type GameEventType = "war" | "treaty" | "capitulation" | "liberation" | "peace" | "proposal" | "era" | "leader";
export interface GameEvent {
  id: number;
  tick: number;
  type: GameEventType;
  title: string;
  text: string;
  countries: { id: number; name: string; color: [number, number, number] }[];
}

/** Snapshot identities at emission so later occupation cannot rewrite an alert. */
export function emitEvent(s: GameState, type: GameEventType, title: string, text: string, ids: number[]) {
  s.events.push({ id: s.nextEventId++, tick: s.tick, type, title, text,
    countries: ids.flatMap((id) => {
      const e = s.empires[id];
      return e ? [{ id, name: e.name, color: [...e.color] as [number, number, number] }] : [];
    }) });
  // Bounded history; monotonic IDs let the UI acknowledge each alert exactly once.
  if (s.events.length > 100) s.events.splice(0, s.events.length - 100);
}

/** Pop-up cards are reserved for events that matter to the player: their realm's wars, treaties and
 *  defeats, calls to arms involving their partners, offers and eras. Everything else stays in the ticker. */
export function showsAsCard(s: GameState, e: GameEvent): boolean {
  if (e.type === "era") return true;
  if (s.spectator || !s.empires[0]?.isPlayer) return e.type === "peace" || (e.type === "war" && e.title === "War declared");
  if (e.type === "proposal") return e.countries.some((c) => c.id === 0);
  const mine = (id: number) => realmOf(s, id) === realmOf(s, 0);
  if (e.countries.some((c) => mine(c.id))) return true;
  // A partner being attacked or answering a call to arms can drag the player in.
  const partner = (id: number) => isAllied(s, realmOf(s, 0), realmOf(s, id)) || hasDefensivePact(s, 0, id);
  return e.type === "war" && e.countries.some((c) => partner(c.id));
}

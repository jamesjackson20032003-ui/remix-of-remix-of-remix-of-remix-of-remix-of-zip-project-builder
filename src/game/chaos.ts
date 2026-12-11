// Optional, bounded chaos scheduler. Deadlines follow country objects through player-ID swaps.
import { CONFIG } from "./config";
import { toolsAiFrozen } from "./extraDevCommands";
import { COUNTRY_LIMIT, chaosIdentity, hasLibraryFlag, chaosPersonalName, canAddCountry } from "./chaosIdentity";
import { godRevolt } from "./cultures";
import { breakTreaty, proposeTreaty, warsOf } from "./alliances";
import { canInvade, isAtWar, launch, msg, realmOf, type Empire, type GameState } from "./state";

export { COUNTRY_LIMIT };
export const chaosInterval = (random = Math.random) => (60 + Math.floor(Math.min(1, Math.max(0, random())) * 60)) * CONFIG.ticksPerSec;
interface Clock {
  countries: Map<Empire, number>;
  treaties: Map<string, { a: Empire; b: Empire; due: number }>;
  war: number;
  named: WeakMap<object, string>;
}
const clocks = new WeakMap<GameState, Clock>();
export function setChaosMode(s: GameState, on: boolean) { s.chaosMode = on; clocks.delete(s); }

export function stepChaos(s: GameState, random = Math.random) {
  if (!s.chaosMode || s.phase !== "play") return;
  let clock = clocks.get(s);
  if (!clock) {
    clock = { countries: new Map(), treaties: new Map(), war: s.tick + 25, named: new WeakMap() };
    clocks.set(s, clock);
  }
  const countries = s.empires.filter((e) => e.alive && e.cells > 0 && !e.isPlayer && !toolsAiFrozen(s, e));
  const eligible = countries.filter((e) => realmOf(s, e.id) === e.id);
  for (const e of clock.countries.keys()) if (!e.alive || e.isPlayer || e.cells <= 0) clock.countries.delete(e);
  let revolted = false;
  for (const e of countries) {
    const due = clock.countries.get(e);
    if (due === undefined) clock.countries.set(e, s.tick + chaosInterval(random));
    else if (s.tick >= due && !revolted) {
      clock.countries.set(e, s.tick + chaosInterval(random));
      revolted = true; // at most one land scan / breakaway per tick
      if (e.revolt && (s.tick - e.revolt.tick < 365 || e.cells < 6)) continue; // splinters only after a year
      if (e.cells >= 4 && canAddCountry(s)) {
        // Epicentre anywhere in the country; a real city keeps its name only when it has a flag.
        const cs = s.cultures;
        let start = -1, preferred: string | undefined;
        const cities = (s.importantCities[e.id] ?? []).filter((c) => s.owner[c.cell] === e.id && !c.name.includes("placeholder") && hasLibraryFlag(c.name));
        if (cities.length && random() < 0.35) { const city = cities[Math.floor(random() * cities.length)]!; preferred = city.name; start = city.cell; }
        else {
          const offset = Math.floor(random() * s.owner.length);
          for (let i = 0; i < s.owner.length; i++) { const c = (i + offset) % s.owner.length; if (s.owner[c] === e.id) { start = c; break; } }
        }
        if (start >= 0) {
          const identity = chaosIdentity(s, preferred, random);
          godRevolt(s, e.id, { ...identity, start, regional: false });
          void cs;
        }
      }
    }
  }
  // Every pact gets its own 60–120 second lifetime, including pre-existing pacts.
  const current = new Set<string>();
  for (const key of new Set([...s.allies, ...s.naps, ...s.defensivePacts])) {
    const a = s.empires[Math.floor(key / 4096)], b = s.empires[key % 4096];
    if (!a || !b || a.isPlayer || b.isPlayer || !a.alive || !b.alive || toolsAiFrozen(s, a) || toolsAiFrozen(s, b)) continue;
    const identity = `${a.id}:${b.id}`;
    current.add(identity);
    const treaty = clock.treaties.get(identity);
    if (!treaty || treaty.a !== a || treaty.b !== b) clock.treaties.set(identity, { a, b, due: s.tick + chaosInterval(random) });
    else if (s.tick >= treaty.due) { breakTreaty(s, a.id, b.id); clock.treaties.delete(identity); }
  }
  for (const key of clock.treaties.keys()) if (!current.has(key)) clock.treaties.delete(key);
  if (s.tick >= clock.war) {
    clock.war = s.tick + 25 + Math.floor(random() * 30);
    const attacker = eligible[Math.floor(random() * eligible.length)];
    if (attacker) {
      const foes = eligible.filter((e) => e !== attacker && canInvade(s, attacker.id, e.id) && !isAtWar(s, attacker.id, e.id) && warsOf(s, e.id).length < 5 && (s.truces?.get(Math.min(e.id, attacker.id) * 4096 + Math.max(e.id, attacker.id)) ?? 0) <= s.tick);
      const target = foes[Math.floor(random() * foes.length)];
      if (target && warsOf(s, attacker.id).length < 5 && attacker.troops * 0.25 >= CONFIG.minOffensiveTroops) {
        launch(s, attacker.id, target.id, attacker.troops * 0.25);
        launch(s, target.id, attacker.id, target.troops * 0.2);
        if (isAtWar(s, attacker.id, target.id)) msg(s, `Chaos: ${attacker.name} launches a campaign against ${target.name}`);
      }
      // Global alliances seek common enemies or a stronger partner; ordinary treaty safeguards apply.
      const partners = eligible.filter((e) => e !== attacker && !isAtWar(s, attacker.id, e.id) && (warsOf(s, attacker.id).some((foe) => isAtWar(s, e.id, foe)) || e.troops >= attacker.troops * 0.4));
      const partner = partners[Math.floor(random() * partners.length)];
      if (partner) proposeTreaty(s, attacker.id, partner.id, random() < 0.5 ? "alliance" : "defensive");
    }
  }
  // Change names only, never movement/combat or the player roster.
  const L = s.leaders;
  if (L && s.tick % 10 === 0) {
    for (const e of countries) {
      const ruler = L.rulers[e.id];
      if (ruler && clock.named.get(ruler) !== ruler.name) { ruler.name = chaosPersonalName(e.name, s.tick, random); clock.named.set(ruler, ruler.name); }
      if (L.bench[e.id]?.length) L.bench[e.id] = [];
    }
    for (const marshal of L.marshals) if (!s.empires[marshal.empire]?.isPlayer && !marshal.stirner && clock.named.get(marshal) !== marshal.name) {
      marshal.name = chaosPersonalName(s.empires[marshal.empire]?.name ?? "Chaos", marshal.id, random); clock.named.set(marshal, marshal.name);
    }
  }
}
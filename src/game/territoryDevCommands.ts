// On-demand sandbox geography; normal simulation has no additional per-tick work.
import { endWar, releaseCell, type Empire, type GameState } from './state';
import { transferPopulation } from './demographics';
import { partitionPuppet, peaceKey, resetPuppetDiplomacy } from './peace';
import { liberatePuppet } from './warfare';
import { ensureUniqueColors } from './uniqueColors';
import type { DevCommand, DevResult } from './devCommands';

export const TERRITORY_DEV_COMMANDS: DevCommand[] = [
  { name: 'buffer', usage: '/buffer <country> [country] [depth]', description: 'Release both sides of a shared land frontier, or ring one country. Depth 1–5 (default 1) on each side; capitals are spared. Raze forts/towns/bases and withdraw local units. Neutral land can be reclaimed; this is not a permanent exclusion zone.', example: '/buffer France Germany 2' },
  { name: 'partition', usage: '/partition <country> [share%] [overlord]', description: 'Create Puppet X and rename the remaining state Free X. Default 30% and your country as overlord; spectators must name an overlord. Whole-number share 1–99, at least 3 cells, capital retained, maximum 250 living countries. Carves connected land when possible and divides reserve troops proportionally.', example: '/partition France 30 Germany' },
  { name: 'reunify', usage: '/reunify <puppet> [free_country]', description: 'Merge a puppet into its independent twin, restoring its base name and pooling land, civilian population, troops and coins. Without a surviving twin, release the puppet instead. Name the twin explicitly when needed.', example: '/reunify Puppet_France Free_France' },
  { name: 'neutralize', aliases: ['unclaim'], usage: '/neutralize <country|x y> [radius]', description: 'Release all of a country, or a land disk at whole-number x y coordinates (radius 0–100, default 1). Raze forts/towns/bases and withdraw local units; civilians remain on the land. A fully unclaimed country is defeated. Land is open to expansion.', example: '/neutralize 120 85 10' },
  { name: 'truce', usage: '/truce <country> [country] [days]', description: 'End the pair’s war, recall attacks and set a mutual truce for 0–36500 whole days (default 300). One country means you and that country; spectators name both. Zero removes the truce. Blocks declarations, not expansion into neutral land.', example: '/truce France Germany 300' },
];
type Helpers = { country: (name: string) => Empire | null; pair: (args: string[]) => [number, number] | null };
const neighbours = (s: GameState, c: number) => {
  const x = c % s.t.w;
  return [x > 0 ? c - 1 : -1, x < s.t.w - 1 ? c + 1 : -1, c >= s.t.w ? c - s.t.w : -1, c + s.t.w < s.owner.length ? c + s.t.w : -1].filter(n => n >= 0);
};
const owned = (s: GameState, id: number) => Array.from(s.owner.keys()).filter(c => s.owner[c] === id);
const integer = (raw: string | undefined, fallback: number) => raw === undefined ? fallback : /^\d+$/.test(raw.replace(/%$/, '')) ? Number(raw.replace(/%$/, '')) : NaN;

/** Withdraw counters, rather than deleting their underlying national army pool. */
function clearLand(s: GameState, cells: Set<number>) {
  const home = new Map<number, number>();
  for (let c = 0; c < s.owner.length; c++) { const id = s.owner[c]; if (id !== undefined && id >= 0 && !cells.has(c) && !home.has(id)) home.set(id, c); }
  if (s.tokens) {
    for (const d of s.tokens.divisions) if (cells.has(d.cell)) { d.cell = home.get(d.empire) ?? -1; d.goal = -1; d.target = -1; d.fighting = false; delete d.route; delete d.assignment; delete d.ferry; }
    s.tokens.divisions = s.tokens.divisions.filter(d => d.cell >= 0);
    s.tokens.garrisons = s.tokens.garrisons.filter(d => !cells.has(d.cell));
    if (s.tokens.guards) s.tokens.guards = s.tokens.guards.filter(d => !cells.has(d.cell));
    if (s.tokens.bases) s.tokens.bases = s.tokens.bases.filter(b => !cells.has(b.cell));
    delete s.tokens.supply; delete s.tokens.baseKey; delete s.tokens.garrisonKey; delete s.tokens.guardTick;
  }
  s.fleets = s.fleets.filter(f => {
    if (!cells.has(f.landing) && !cells.has(f.port)) return true;
    const e = s.empires[f.empire]; if (e) e.troops += Math.max(0, f.troops);
    s.treasury.coins[f.empire] = (s.treasury.coins[f.empire] ?? 0) + (f.coins ?? 0); return false;
  });
  for (const o of s.offensives) { o.fronts = []; if (cells.has(o.origin)) o.origin = home.get(o.from) ?? -1; }
  for (const r of s.leaders?.rulers ?? []) if (r && cells.has(r.cell)) { const id = s.leaders?.rulers.indexOf(r) ?? -1; r.cell = home.get(id) ?? -1; r.dest = -1; r.path = []; r.front = -1; delete r.ferry; }
  for (const m of s.leaders?.marshals ?? []) if (cells.has(m.cell)) { m.cell = home.get(m.empire) ?? -1; m.goal = -1; m.path = []; m.front = -1; delete m.ferry; }
  if (s.towns) { s.towns = s.towns.filter(t => !cells.has(t.cell)); s.townAt?.fill(-1); s.towns.forEach((t, i) => { if (s.townAt) s.townAt[t.cell] = i; }); }
  for (const c of cells) { if (s.fort) s.fort[c] = 0; s.siegeProgress[c] = 0; s.siegeAttacker[c] = -1; releaseCell(s, c); }
  s.flow.revision++; if (s.demography) s.demography.revision++;
}

export function executeTerritoryDevCommand(s: GameState, actor: number, name: string, args: string[], h: Helpers): DevResult | null {
  const def = TERRITORY_DEV_COMMANDS.find(c => c.name === name || c.aliases?.includes(name)); if (!def) return null;
  const bad = (text = `Usage: ${def.usage}; use underscores or quotes for country names.`): DevResult => ({ text, error: true });
  const done = (text: string): DevResult => { ensureUniqueColors(s); return { text, effects: { refresh: true } }; };
  if (name === 'truce') {
    const suffix = args.length > 1 && /^\d+$/.test(args.at(-1) ?? '');
    const days = integer(suffix ? args.at(-1) : undefined, 300), ids = h.pair(suffix ? args.slice(0, -1) : args);
    if (!ids || !Number.isInteger(days) || days < 0 || days > 36500) return bad();
    endWar(s, ...ids); const key = peaceKey(...ids); s.godWarUntil?.delete(key);
    if (days === 0) s.truces?.delete(key); else (s.truces ??= new Map()).set(key, s.tick + days);
    return done(`${s.empires[ids[0]]?.name} and ${s.empires[ids[1]]?.name}: ${days}-day truce.`);
  }
  if (name === 'partition') {
    const target = h.country(args[0] ?? '');
    const hasShare = /^\d+%?$/.test(args[1] ?? '');
    const share = integer(hasShare ? args[1] : undefined, 30);
    const lordArgs = args.slice(hasShare ? 2 : 1);
    const lord = lordArgs.length ? h.country(lordArgs.join(' ')) : actor >= 0 ? s.empires[actor] : undefined;
    if (!target || !lord?.alive || target.id === lord.id || s.overlord?.has(target.id) || s.overlord?.has(lord.id) || share < 1 || share > 99 || !Number.isInteger(share)) return bad();
    if (s.empires.filter(e => e.alive).length >= 250) return bad('Maximum 250 living countries.');
    const cells = owned(s, target.id).filter(c => c !== s.capital[target.id]), count = Math.floor(target.cells * share / 100);
    if (count < 3 || count > cells.length) return bad('Partition needs at least 3 cells and must leave the original capital.');
    const seed = cells.find(c => neighbours(s, c).some(n => s.owner[n] === lord.id)) ?? cells[0]; if (seed === undefined) return bad();
    const region: number[] = [], seen = new Set<number>(), allowed = new Set(cells);
    const grow = (start: number) => { const queue = [start]; seen.add(start); for (let i = 0; i < queue.length && region.length < count; i++) { const c = queue[i]; if (c === undefined) continue; region.push(c); for (const n of neighbours(s, c)) if (allowed.has(n) && !seen.has(n)) { seen.add(n); queue.push(n); } } };
    grow(seed); for (const c of cells) if (region.length < count && !seen.has(c)) grow(c);
    const id = partitionPuppet(s, lord.id, target.id, region, target.id);
    return id === undefined ? bad('Not enough eligible land for a partition.') : done(`${s.empires[id]?.name}: ${region.length} cells under ${lord.name}; ${target.name} remains independent.`);
  }
  if (name === 'reunify') {
    const puppet = h.country(args[0] ?? ''); if (!puppet || !s.overlord?.has(puppet.id)) return bad('Choose a current puppet.');
    const base = (puppet.origName ?? puppet.name).replace(/^(Puppet |Free )/, '');
    const twin = args.length > 1 ? h.country(args.slice(1).join(' ')) : s.empires.find(e => e.alive && e.cells > 0 && e.id !== puppet.id && e.name === `Free ${base}`);
    if (args.length > 1 && !twin) return bad('That independent twin was not found.');
    if (!twin) { liberatePuppet(s, puppet.id); puppet.name = base; return done(`${base} is independent; no surviving twin to merge.`); }
    if (twin.id === puppet.id || s.overlord?.has(twin.id)) return bad('Choose a different independent country as the twin.');
    const cells = owned(s, puppet.id);
    const troops = puppet.troops + s.offensives.filter(o => o.from === puppet.id).reduce((n, o) => n + Math.max(0, o.troops), 0) + s.fleets.filter(f => f.empire === puppet.id).reduce((n, f) => n + Math.max(0, f.troops), 0);
    const coins = (s.treasury.coins[puppet.id] ?? 0) + s.fleets.filter(f => f.empire === puppet.id).reduce((n, f) => n + (f.coins ?? 0), 0);
    resetPuppetDiplomacy(s, puppet.id);
    s.overlord?.delete(puppet.id);
    for (const [id, lord] of s.overlord ?? []) if (lord === puppet.id) s.overlord?.set(id, twin.id);
    // releaseCell performs the existing defeat cleanup; population is then credited once.
    for (const c of cells) { releaseCell(s, c); transferPopulation(s, c, -1, twin.id); s.owner[c] = twin.id; twin.cells++; const town = s.towns?.[s.townAt?.[c] ?? -1]; if (town) town.owner = twin.id; }
    twin.troops += troops; s.treasury.coins[twin.id] = (s.treasury.coins[twin.id] ?? 0) + coins; s.treasury.coins[puppet.id] = 0;
    twin.name = base; if (s.tokens) { s.tokens.garrisons = s.tokens.garrisons.filter(d => d.empire !== puppet.id); if (s.tokens.guards) s.tokens.guards = s.tokens.guards.filter(d => d.empire !== puppet.id); delete s.tokens.supply; }
    if (s.leaders) { s.leaders.rulers[puppet.id] = null; for (const m of s.leaders.marshals) if (m.empire === puppet.id) m.empire = twin.id; }
    s.flow.revision++; return done(`${base} reunified: ${cells.length} cells merged.`);
  }
  if (name === 'neutralize' || name === 'unclaim') {
    const cells = new Set<number>();
    if (args.length >= 2 && /^\d+$/.test(args[0] ?? '') && /^\d+$/.test(args[1] ?? '')) {
      const x = Number(args[0]), y = Number(args[1]), r = integer(args[2], 1);
      if (args.length > 3 || x >= s.t.w || y >= s.t.h || !Number.isInteger(r) || r < 0 || r > 100) return bad();
      for (let cy = Math.max(0, y - r); cy <= Math.min(s.t.h - 1, y + r); cy++) for (let cx = Math.max(0, x - r); cx <= Math.min(s.t.w - 1, x + r); cx++) if ((cx - x) ** 2 + (cy - y) ** 2 <= r * r && s.t.terrain[cy * s.t.w + cx] === 1 && s.owner[cy * s.t.w + cx] >= 0) cells.add(cy * s.t.w + cx);
    } else { const e = h.country(args.join(' ')); if (!e) return bad(); for (const c of owned(s, e.id)) cells.add(c); }
    clearLand(s, cells); return done(`${cells.size} cells neutralized; open to expansion.`);
  }
  if (name === 'buffer') {
    const suffix = /^\d+$/.test(args.at(-1) ?? '') && args.length > 1;
    const depth = integer(suffix ? args.at(-1) : undefined, 1), names = suffix ? args.slice(0, -1) : args;
    if (depth < 1 || depth > 5 || !Number.isInteger(depth)) return bad();
    const ids = names.length > 1 ? h.pair(names) : null, a = ids ? s.empires[ids[0]] : h.country(names.join(' ')), b = ids ? s.empires[ids[1]] : undefined;
    if (!a || (names.length > 1 && !ids)) return bad();
    const cells = new Set<number>(), owners = new Set(b ? [a.id, b.id] : [a.id]);
    for (const c of owned(s, a.id)) for (const n of neighbours(s, c)) if (b ? s.owner[n] === b.id : s.owner[n] !== a.id && s.t.terrain[n] === 1) { cells.add(c); if (b) cells.add(n); }
    let frontier = [...cells]; for (let d = 1; d < depth; d++) { const next: number[] = []; for (const c of frontier) for (const n of neighbours(s, c)) if (owners.has(s.owner[n]) && !cells.has(n)) { cells.add(n); next.push(n); } frontier = next; }
    for (const id of owners) cells.delete(s.capital[id] ?? -1);
    if (!cells.size) return bad('No eligible shared land frontier.');
    clearLand(s, cells); return done(`${cells.size} cells form a neutral buffer (${depth} deep per side); open to expansion.`);
  }
  return bad();
}
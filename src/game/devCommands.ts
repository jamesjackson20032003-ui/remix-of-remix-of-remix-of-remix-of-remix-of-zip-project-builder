// Pure Tools commands. UI state is returned as effects; online games execute through applyAction.
import { godAnnex, godCoins, godTroops, godWorldPeace, godWorldWar } from "./god";
import { godRevolt } from "./cultures";
import { EXTRA_DEV_COMMANDS, executeExtraDevCommand } from "./extraDevCommands";
import { TERRITORY_DEV_COMMANDS, executeTerritoryDevCommand } from "./territoryDevCommands";
import { launchNuke } from "./missiles";
import { setChaosMode } from "./chaos";
import { chaosIdentity } from "./chaosIdentity";
import { switchCountry } from "./switchCountry";
import { ensureUniqueColors } from "./uniqueColors";
import { FORT_MAX, liberatePuppet, makePuppet } from "./warfare";
import { capture, godAlly, godBreak, godPeace, godWar, rebuildCapitalIndex, spectate, tick, type Empire, type GameState } from "./state";

export interface DevEffects { refresh?: boolean; god?: boolean; speed?: number; chaos?: boolean; debug?: boolean; fps?: boolean; focus?: number; walk?: boolean }
export interface DevResult { text: string; error?: boolean; clear?: boolean; effects?: DevEffects }
export interface DevContext { online?: boolean }
export interface DevCommand { name: string; usage: string; description: string; example: string; aliases?: string[]; soloOnly?: boolean }

export const DEV_COMMANDS: DevCommand[] = [
  ...EXTRA_DEV_COMMANDS,
  ...TERRITORY_DEV_COMMANDS,
  { name: "help", usage: "/help [command]", description: "Show every command or detailed help for one.", example: "/help annex" },
  { name: "clear", usage: "/clear", description: "Clear this console's visible history.", example: "/clear" },
  { name: "list", usage: "/list [search]", description: "List living countries and their IDs.", example: "/list France" },
  { name: "stats", usage: "/stats", description: "Show date, countries, wars, divisions and performance counters.", example: "/stats" },
  { name: "troops", usage: "/troops <amount> [country]", description: "Add troops; k and m suffixes work.", example: "/troops 500k France" },
  { name: "coins", usage: "/coins <amount> [country]", description: "Add treasury coins to a country.", example: "/coins 50k" },
  { name: "god", usage: "/god", description: "Toggle god mode for the local game.", example: "/god", soloOnly: true },
  { name: "heal", usage: "/heal [country]", description: "Restore division readiness, supply and recovery.", example: "/heal France", aliases: ["resupply"] },
  { name: "nuke", usage: "/nuke <country|x y>", description: "Launch a free nuclear missile at any country (or x y coordinates), without troop, treaty or reload requirements.", example: "/nuke France" },
  { name: "forts", usage: "/forts <0-5> [country]", description: "Set every owned cell's fortification level.", example: "/forts 5 France" },
  { name: "annex", usage: "/annex <country>", description: "Annex a country into yours; spectators use two countries (first annexes second).", example: "/annex France" },
  { name: "tag", usage: "/tag <country>", description: "Take control of another country without resetting the world.", example: "/tag France", aliases: ["possess"], soloOnly: true },
  { name: "puppet", usage: "/puppet <country>", description: "Make a country your puppet; spectators name overlord then puppet.", example: "/puppet France" },
  { name: "liberate", usage: "/liberate <country>", description: "Release a puppet and restore its identity.", example: "/liberate France" },
  { name: "balkanize", usage: "/balkanize <country> [parts]", description: "Split a country into 2–8 connected revolutionary states.", example: "/balkanize France 4" },
  { name: "cleanborders", usage: "/cleanborders [country]", description: "Remove isolated one-cell enclaves by transferring them to a neighbour.", example: "/cleanborders France" },
  { name: "war", usage: "/war <country> [country]", description: "Force a war; one country means you versus that country.", example: "/war France Germany" },
  { name: "peace", usage: "/peace <country> [country]", description: "Force peace between two countries.", example: "/peace France Germany" },
  { name: "ally", usage: "/ally <country> [country]", description: "Create a total alliance between two countries.", example: "/ally France Germany" },
  { name: "break", usage: "/break <country> [country]", description: "Break every treaty between two countries.", example: "/break France Germany" },
  { name: "worldwar", usage: "/worldwar", description: "Start a global free-for-all.", example: "/worldwar" },
  { name: "worldpeace", usage: "/worldpeace", description: "End every active war and recall forces.", example: "/worldpeace" },
  { name: "yesman", usage: "/yesman [on|off]", description: "Make computer countries accept player treaty offers.", example: "/yesman on", soloOnly: true },
  { name: "day", usage: "/day <1-365>", description: "Advance the world by a bounded number of days.", example: "/day 30", aliases: ["tick"] },
  { name: "speed", usage: "/speed <0.5-8>", description: "Set solo simulation speed; online speed remains a host room setting.", example: "/speed 4", soloOnly: true },
  { name: "chaos", usage: "/chaos [on|off]", description: "Toggle Chaos Mode without changing the selected map.", example: "/chaos on" },
  { name: "revolt", usage: "/revolt <country>", description: "Start an immediate armed revolution.", example: "/revolt France" },
  { name: "observe", usage: "/observe", description: "Become a spectator while the world continues.", example: "/observe", soloOnly: true },
  { name: "debug", usage: "/debug", description: "Toggle the diagnostic map overlay.", example: "/debug", soloOnly: true },
  { name: "firstperson", usage: "/firstperson", description: "Walk the world in first person from the map centre.", example: "/firstperson", soloOnly: true },
  { name: "fps", usage: "/fps", description: "Toggle the frame-rate meter.", example: "/fps", soloOnly: true },
  { name: "refresh", usage: "/refresh", description: "Refresh colours, labels and the visible map.", example: "/refresh" },
];

const commandMap = new Map(DEV_COMMANDS.flatMap((c) => [c.name, ...(c.aliases ?? [])].map((name) => [name, c] as const)));
export const findDevCommand = (name: string) => commandMap.get(name.toLowerCase());
export const normalizeDevInput = (input: string) => input.trim() ? `/${input.trim().replace(/^\/+/, "")}` : "";
const countryToken = (name: string) => name.trim().replace(/\s+/g, "_");
const countryQuery = (name: string) => name.trim().replace(/_/g, " ").replace(/\s+/g, " ").toLowerCase();
export function countryNames(s: GameState): string[] { return s.empires.filter((e) => e.alive && e.cells > 0).map((e) => countryToken(e.name)); }

export function completeDevCommand(input: string, s: GameState | null): string {
  input = input.trim() ? `/${input.trimStart().replace(/^\/+/, "")}` : "";
  const parts = input.slice(1).match(/"[^"]*"|\S+/g) ?? [];
  if (!parts.length) return input;
  const candidates = parts.length === 1 && !input.endsWith(" ") ? [...commandMap.keys()] : s ? countryNames(s) : [];
  const start = input.search(/[\s"](?=[^\s"]*$)/);
  const prefix = start < 0 ? "/" : input.slice(0, start + 1);
  const fragment = (parts[parts.length - 1] ?? "").replaceAll('"', "").toLowerCase();
  const match = candidates.filter((name) => name.toLowerCase().startsWith(fragment)).sort()[0];
  if (!match) return input;
  return `${prefix.replace(/"$/, "")}${match} `;
}

function words(input: string): string[] {
  const out: string[] = [];
  for (const match of input.matchAll(/"([^"]*)"|(\S+)/g)) out.push(match[1] ?? match[2] ?? "");
  return out;
}
function numberArg(raw: string | undefined): number | null {
  if (!raw) return null;
  const m = /^([+-]?\d+(?:\.\d+)?)([km])?$/i.exec(raw);
  if (!m) return null;
  const n = Number(m[1]) * (m[2]?.toLowerCase() === "k" ? 1_000 : m[2]?.toLowerCase() === "m" ? 1_000_000 : 1);
  return Number.isFinite(n) && Math.abs(n) <= 1_000_000_000 ? n : null;
}
function country(s: GameState, raw: string): Empire | null {
  const q = countryQuery(raw);
  if (!q) return null;
  if (/^\d+$/.test(q)) return s.empires[Number(q)]?.alive ? s.empires[Number(q)] : null;
  const alive = s.empires.filter((e) => e.alive && e.cells > 0);
  return alive.find((e) => countryQuery(e.name) === q) ?? alive.find((e) => countryQuery(e.origName ?? "") === q) ?? alive.find((e) => countryQuery(e.name).startsWith(q)) ?? null;
}
function one(s: GameState, args: string[], actor: number): Empire | null { return country(s, args.join(" ")) ?? (args.length === 0 ? s.empires[actor] ?? null : null); }
function pair(s: GameState, args: string[], actor: number): [number, number] | null {
  if (args.length === 1) { const b = country(s, args[0]!); return b && actor >= 0 && actor !== b.id ? [actor, b.id] : null; }
  for (let i = 1; i < args.length; i++) {
    const a = country(s, args.slice(0, i).join(" ")), b = country(s, args.slice(i).join(" "));
    if (a && b && a.id !== b.id) return [a.id, b.id];
  }
  return null;
}
function pairOrActor(s: GameState, args: string[], actor: number): [number, number] | null {
  const direct = pair(s, args, actor); if (direct) return direct;
  // Unquoted multi-word single target: actor vs the whole argument.
  const b = country(s, args.join(" "));
  return b && actor >= 0 && actor !== b.id ? [actor, b.id] : null;
}
function onOff(raw: string | undefined, current: boolean): boolean | null { return raw === undefined ? !current : raw === "on" ? true : raw === "off" ? false : null; }
function capitalCell(s: GameState, id: number): number { const cell = s.capital[id]; return cell !== undefined && cell >= 0 ? cell : s.owner.indexOf(id); }

export function localDevCommand(input: string, s: GameState | null): DevResult | null {
  const args = words(input.trim().replace(/^\/+/, ""));
  const name = (args.shift() ?? "").toLowerCase();
  if (name === "help") {
    const topic = args.length ? findDevCommand(args[0] ?? "") : null;
    if (args.length && !topic) return { text: `No help for “${args.join(" ")}”.`, error: true };
    return { text: topic ? `${topic.usage}\n${topic.description}\nExample: ${topic.example}${topic.soloOnly ? "\nSolo only." : ""}` : DEV_COMMANDS.map((c) => `${c.usage} — ${c.description}${c.soloOnly ? " (solo)" : ""}`).join("\n") };
  }
  if (name === "clear") return { text: "", clear: true };
  if (name !== "list" && name !== "stats") return null;
  if (!s) return { text: "The map is still loading.", error: true };
  if (name === "list") {
    const q = countryQuery(args.join(" "));
    const list = s.empires.filter((e) => e.alive && e.cells > 0 && (!q || countryQuery(e.name).includes(q))).map((e) => `#${e.id} ${countryToken(e.name)}${countryToken(e.name) !== e.name ? ` (${e.name})` : ""} · ${e.cells} land · ${Math.round(e.troops).toLocaleString()} troops`);
    return { text: list.slice(0, 30).join("\n") + (list.length > 30 ? `\n… ${list.length - 30} more` : "") || "No matching living countries." };
  }
  if (name === "stats") return { text: `Day ${s.tick} · ${s.empires.filter((e) => e.alive).length} countries · ${s.wars.size} wars · ${s.offensives.length} armies · ${s.tokens?.divisions.length ?? 0} divisions · ${s.fleets.length} transports` };
  return null;
}

export function executeDevCommand(s: GameState, actor: number, input: string, context: DevContext = {}): DevResult {
  const args = words(input.trim().replace(/^\/+/, ""));
  const name = (args.shift() ?? "").toLowerCase();
  const def = findDevCommand(name);
  if (!def) return { text: `Unknown command /${name || "…"}. Try /help.`, error: true };
  if (def.soloOnly && context.online) return { text: `${def.usage} is solo-only; the shared match keeps its normal player and host rules.`, error: true };
  const local = localDevCommand(input, s);
  if (local) return local;
  const territory = executeTerritoryDevCommand(s, actor, name, args, { country: raw => country(s, raw), pair: a => pairOrActor(s, a, actor) });
  if (territory) return territory;
  const extra = executeExtraDevCommand(s, actor, name, args, { one: (a, id) => one(s, a, id), pair: (a) => pair(s, a, actor), number: numberArg, capital: (id) => capitalCell(s, id) });
  if (extra) return extra;
  if (name === "troops" || name === "coins") {
    const amount = numberArg(args[0]); const e = one(s, args.slice(1), actor);
    if (amount === null || !e) return { text: `Usage: ${def.usage}`, error: true };
    return { text: name === "troops" ? godTroops(s, e.id, amount) : godCoins(s, e.id, amount) };
  }
  if (name === "god") { const on = !s.godMode; s.godMode = on; return { text: `God mode ${on ? "on" : "off"}.`, effects: { god: on } }; }
  if (name === "heal" || name === "resupply") {
    const e = one(s, args, actor); if (!e) return { text: `Usage: ${def.usage}`, error: true };
    let n = 0; for (const d of s.tokens?.divisions ?? []) if (d.empire === e.id) { d.readiness = 1; d.supplied = true; d.recovering = false; n++; }
    return { text: `${e.name}: ${n} divisions fully ready and supplied.`, effects: { refresh: true } };
  }
  if (name === "nuke") {
    if (s.noMissiles) return { text: "Missiles are off in this game", error: true };
    let target = -1;
    if (args.length === 2 && args.every(a => /^\d+$/.test(a))) {
      const x = Number(args[0]), y = Number(args[1]);
      if (x >= s.t.w || y >= s.t.h) return { text: "Off the map", error: true };
      target = y * s.t.w + x;
    } else { const e = one(s, args, actor); if (e) target = capitalCell(s, e.id); }
    if (target < 0) return { text: "Usage: /nuke <country|x y>", error: true };
    const by = s.empires[actor]?.alive ? actor : s.empires.find(e => e.alive && e.cells > 0)?.id;
    if (by === undefined) return { text: "No launch country available.", error: true };
    const result = launchNuke(s, by, target, true);
    return { text: typeof result === "string" ? result : "Nuclear missile launched.", error: typeof result === "string" };
  }
  if (name === "forts") {
    const level = numberArg(args[0]), e = one(s, args.slice(1), actor);
    if (level === null || level < 0 || level > FORT_MAX || !e) return { text: `Usage: ${def.usage}`, error: true };
    s.fort ??= new Uint8Array(s.owner.length); let n = 0;
    for (let c = 0; c < s.owner.length; c++) if (s.owner[c] === e.id) { s.fort[c] = Math.round(level); n++; }
    return { text: `${e.name}: ${n} cells set to fort level ${level}.`, effects: { refresh: true } };
  }
  if (name === "annex" || name === "puppet") {
    const ids = pairOrActor(s, args, actor); if (!ids) return { text: `Usage: ${def.usage}; use underscores for multi-word names.`, error: true };
    const text = name === "annex" ? godAnnex(s, ids[0], ids[1]) : (makePuppet(s, ids[0], ids[1]), `${s.empires[ids[0]]!.name} subjugates ${s.empires[ids[1]]!.origName ?? s.empires[ids[1]]!.name}`);
    ensureUniqueColors(s); return { text, effects: { refresh: true } };
  }
  if (name === "liberate") {
    const e = one(s, args, actor); if (!e || s.overlord?.get(e.id) === undefined) return { text: "Choose a current puppet.", error: true };
    liberatePuppet(s, e.id); ensureUniqueColors(s); return { text: `${e.name} is independent.`, effects: { refresh: true } };
  }
  if (name === "balkanize") {
    const last = numberArg(args.at(-1)); const parts = last === null ? 3 : Math.round(last);
    const e = one(s, last === null ? args : args.slice(0, -1), -1);
    if (!e || parts < 2 || parts > 8 || e.cells < parts * 4) return { text: "Usage: /balkanize <country> [2-8]; the country needs four cells per part.", error: true };
    const made = balkanize(s, e.id, parts); return { text: made ? `${e.name} splits into ${made} states.` : "Not enough room for a clean partition.", ...(made ? {} : { error: true }), effects: { refresh: true } };
  }
  if (name === "cleanborders") {
    const e = one(s, args, actor); if (!e) return { text: `Usage: ${def.usage}`, error: true };
    let n = 0; const w = s.t.w;
    for (let c = 0; c < s.owner.length && s.empires[e.id]?.alive; c++) {
      if (s.owner[c] !== e.id || s.capitalAt[c] >= 0 || s.importantAt[c] >= 0) continue;
      const x = c % w, neighbours = [x > 0 ? c - 1 : -1, x < w - 1 ? c + 1 : -1, c >= w ? c - w : -1, c + w < s.owner.length ? c + w : -1];
      if (neighbours.some((m) => m >= 0 && s.owner[m] === e.id)) continue;
      const next = neighbours.map((m) => m >= 0 ? s.owner[m] : -1).find((id) => id !== undefined && id >= 0 && id !== e.id && s.empires[id]?.alive);
      if (next !== undefined) { capture(s, c, next); n++; }
    }
    return { text: `${e.name}: ${n} isolated cells cleaned.`, effects: { refresh: true } };
  }
  if (["war", "peace", "ally", "break"].includes(name)) {
    const ids = pairOrActor(s, args, actor); if (!ids) return { text: `Usage: ${def.usage}; use underscores for multi-word names.`, error: true };
    const text = name === "war" ? godWar(s, ...ids) : name === "peace" ? godPeace(s, ...ids) : name === "ally" ? godAlly(s, ...ids) : godBreak(s, ...ids);
    return { text, effects: { refresh: true } };
  }
  if (name === "worldwar" || name === "worldpeace") return { text: name === "worldwar" ? godWorldWar(s) : godWorldPeace(s), effects: { refresh: true } };
  if (name === "yesman") { const on = onOff(args[0], s.proposalCooldowns?.get(-1) === -1); if (on === null) return { text: "Usage: /yesman [on|off]", error: true }; (s.proposalCooldowns ??= new Map()).set(-1, on ? -1 : 0); return { text: `Yesman ${on ? "on" : "off"}.` }; }
  if (name === "day" || name === "tick") {
    const days = numberArg(args[0]); if (days === null || days < 1 || days > 365) return { text: "Usage: /day <1-365>", error: true };
    for (let i = 0; i < Math.floor(days) && s.phase === "play"; i++) tick(s);
    return { text: `Advanced to day ${s.tick}.`, effects: { refresh: true } };
  }
  if (name === "speed") { const speed = numberArg(args[0]); if (speed === null || speed < 0.5 || speed > 8) return { text: "Usage: /speed <0.5-8>", error: true }; return { text: `Simulation speed ${speed}×.`, effects: { speed } }; }
  if (name === "chaos") { const on = onOff(args[0], !!s.chaosMode); if (on === null) return { text: "Usage: /chaos [on|off]", error: true }; setChaosMode(s, on); return { text: `Chaos Mode ${on ? "on" : "off"}.`, effects: { chaos: on } }; }
  if (name === "revolt") { const e = one(s, args, actor); if (!e) return { text: "Usage: /revolt <country>", error: true }; const text = godRevolt(s, e.id); ensureUniqueColors(s); return { text, effects: { refresh: true } }; }
  if (name === "tag" || name === "possess") {
    const e = one(s, args, -1); if (!e) return { text: "Usage: /tag <country>", error: true };
    const error = switchCountry(s, e.id); return { text: error ?? `You now control ${s.empires[0]!.name}.`, error: !!error, ...(error ? {} : { effects: { refresh: true, focus: 0 } }) };
  }
  if (name === "observe") { spectate(s); return { text: "Spectating; the world continues.", effects: { god: true } }; }
  if (name === "debug") return { text: `Debug overlay ${s.debug ? "off" : "on"}.`, effects: { debug: !s.debug } };
  if (name === "firstperson") return { text: "Entering first-person view.", effects: { walk: true } };
  if (name === "fps") return { text: "FPS meter toggled.", effects: { fps: true } };
  if (name === "refresh") { ensureUniqueColors(s); return { text: "Map, labels and country colours refreshed.", effects: { refresh: true } }; }
  return { text: "Command unavailable.", error: true };
}

function balkanize(s: GameState, id: number, parts: number): number {
  const parent = s.empires[id]; if (!parent) return 0;
  const owned: number[] = []; for (let c = 0; c < s.owner.length; c++) if (s.owner[c] === id) owned.push(c);
  const made: Empire[] = [];
  for (let p = 1; p < parts; p++) {
    const start = owned[Math.floor(p * owned.length / parts)]; if (start === undefined || s.owner[start] !== id) continue;
    const target = Math.floor(owned.length / parts), region = [start], seen = new Set(region), frontier: number[] = [];
    const add = (c: number) => { const x = c % s.t.w; for (const n of [x > 0 ? c - 1 : -1, x < s.t.w - 1 ? c + 1 : -1, c >= s.t.w ? c - s.t.w : -1, c + s.t.w < s.owner.length ? c + s.t.w : -1]) if (n >= 0 && s.owner[n] === id && !seen.has(n)) { seen.add(n); frontier.push(n); } };
    add(start);
    while (frontier.length && region.length < target) { const k = Math.floor(Math.random() * frontier.length), c = frontier[k]!; frontier[k] = frontier.at(-1)!; frontier.pop(); if (s.owner[c] === id) { region.push(c); add(c); } }
    const identity = chaosIdentity(s, `${parent.name} Free State ${p}`);
    const rebel: Empire = { ...parent, ...identity, id: s.empires.length, color: [...parent.color], cells: 0, troops: Math.max(2, parent.troops / parts), alive: true, isPlayer: false, revolt: { parent: id, tick: s.tick }, nextThink: s.tick + p };
    delete rebel.toolsStatus; delete rebel.flagIdentity; delete rebel.flagSvg; delete rebel.leaderDef; delete rebel.origName; delete rebel.origColor; delete rebel.origAllies;
    s.empires.push(rebel);
    const cap = new Int32Array(s.empires.length).fill(-1); cap.set(s.capital); s.capital = cap;
    s.capitalCities.push(undefined); s.importantCities.push([]); s.peakCells.push(0); s.lastLost.push(s.tick); s.treasury.coins.push(0); s.treasury.fatigue.push(0); s.treasury.rate.push(0); s.treasury.cap.push(0); s.treasury.broke.push(0); s.flow.surge.push(0); s.cultures?.core.push(-1);
    for (const c of region) if (s.owner[c] === id) capture(s, c, rebel.id);
    if (rebel.cells) { const cell = region.find((c) => s.owner[c] === rebel.id) ?? s.owner.indexOf(rebel.id); s.capital[rebel.id] = cell; s.capitalCities[rebel.id] = { cell, name: `${rebel.name} capital`, x: cell % s.t.w + 0.5, y: Math.floor(cell / s.t.w) + 0.5 }; made.push(rebel); }
  }
  rebuildCapitalIndex(s); ensureUniqueColors(s); return made.length + (made.length ? 1 : 0);
}

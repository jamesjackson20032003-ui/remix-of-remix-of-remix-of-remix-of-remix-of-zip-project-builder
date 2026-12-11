import type { GameState } from "./state";

export interface TutorialSignals { camera: boolean; court: boolean; settings: boolean; paused: boolean; built: boolean; reserve?: boolean; display?: boolean; diplomacy?: boolean }
export interface Lesson { id: string; title: string; objective: string; explanation: string; chapter: string; pause?: boolean; target?: "bottom" | "settings" | "court" | "diplomacy" }
export const LESSONS: readonly Lesson[] = [
  { id: "start", title: "Choose your realm", objective: "Tap the blue Training Realm to begin.", explanation: "Academy is your capital. Border Realm shares a land frontier; Island Realm is across the strait. The unclaimed western island is expansion practice. Other countries remain playable too.", chapter: "basics" },
  { id: "camera", title: "Explore the map", objective: "Pan and zoom the map.", explanation: "Drag empty map space to pan. Scroll to zoom; on a phone use two fingers to pinch and pan. Names progressively appear as you zoom. The leaderboard jumps to a country's capital.", chapter: "controls" },
  { pause: true, id: "pause", title: "Control time", objective: "Pause with the top-bar pause button, Space or P.", explanation: "Use pause to think before ordering troops. Resume with the same control. The date advances one day per simulation tick; Settings controls speed.", chapter: "controls" },
  { id: "alliances", pause: true, target: "diplomacy", title: "Alliances and factions", objective: "Tap a neighbour to inspect treaties; try an alliance if they accept.", explanation: "Non-aggression blocks attacks. Defensive pacts answer qualifying attacks; total alliances cooperate across wars and form factions with shared transit. Members retain their own land, troops and treasury. Breaking a total alliance costs 20 reputation; other treaties cost 10. A treaty partner can receive a 10% treasury subsidy. You can review this without making a permanent agreement.", chapter: "diplomacy" },
  { id: "reserve", pause: true, target: "bottom", title: "Bottom bar and reserves", objective: "Adjust Reserve in the bottom bar, then resume to practise.", explanation: "Reserve holds back troops for defence (0–40%). Send % commits a share to the next order; it does not resize existing armies. Expand targets unclaimed land. In Flow the bar allocates dollars instead. Fortify, City, Silo, SAM and Missile spend the displayed troops; Auto enables automatic strikes. Hide/Show controls collapses or restores the bar.", chapter: "controls" },
  { id: "war", title: "Diplomacy first", objective: "Tap Border Realm and declare war.", explanation: "A declaration lets you attack. Non-aggression and alliances restrict hostile orders. Read the other country's strength before committing; use peace to end a costly war.", chapter: "diplomacy" },
  { id: "army", title: "Command an army", objective: "Send an attack into enemy territory.", explanation: "Choose the troop percentage, then attack from your territory or the diplomacy dialog. In Tokens, select an army or drag a counter; Advance, Hold, Split, Retreat and reinforcement control its divisions. See the guide for supply and readiness.", chapter: "combat" },
  { pause: true, target: "court", id: "court", title: "Court and command", objective: "Open Court and command using the crown.", explanation: "Keep the ruler at court for city defence and recruitment, or campaign with the Royal Guard. Assign Mira Vale to the enemy front. Bonuses only count when the legion arrives; moving a general is not instant.", chapter: "leaders" },
  { pause: true, id: "raider", title: "Locust & the wandering raider", objective: "Read the wandering commander guide, then continue when ready.", explanation: "The special wandering raider in this version is Max Stirner. He starts with Island Realm in this map. His broken corps releases him as a nomad instead of killing him; when he crosses your land he may offer to join. This is optional, not a required victory objective.", chapter: "raider" },
  { id: "city", title: "Take a fortified city", objective: "Capture an enemy capital or secondary city.", explanation: "Cities require a siege: reaching the marker does not instantly capture it. A captured capital can offer puppet, peace or fight-on terms. Watch your own capital while advancing.", chapter: "cities" },
  { id: "capitulation", pause: true, target: "bottom", title: "Capitulation and a puppet ring", objective: "Review Puppet, Peace and Fight on when capital terms appear.", explanation: "Puppet keeps the defeated country as a subordinate state in a darker shade of your colour. It pays 25% of recruitment (not its whole treasury), and its overlord controls treaties. A ring of puppet neighbours is a strategy for buffering your homeland, not a separate button or shield. Peace ends the war with current borders; Fight on continues toward annexation. Terms appear only after a real capital capture; you can review and skip this lesson.", chapter: "cities" },
  { id: "build", title: "Build your defences", objective: "Build a fort, city, silo or SAM site.", explanation: "The bottom actions spend troops. Fortify strengthens borders; cities support growth; silos launch missiles; SAM batteries intercept them. Check the displayed cost before spending.", chapter: "infrastructure" },
  { id: "sea", title: "Cross the water", objective: "Send a distant attack or move an army across the strait.", explanation: "Transport orders travel before combat begins. Units board boats at the shore. Water bridges can enable short crossings; hide them visually without disabling them. You can skip if your armies have already crossed.", chapter: "crossings" },
  { id: "settings", pause: true, target: "settings", title: "Make the map yours", objective: "Open Settings from the Menu.", explanation: "Explore combat, pace, speed, map size, rebellions and every display layer. Appearance switches do not remove real armies or change sovereignty. Map-size changes apply when a map is rebuilt.", chapter: "settings" },
  { id: "display", pause: true, target: "settings", title: "Read the map layers", objective: "Open Settings and change a display layer.", explanation: "Try Labels by zoom, Political/Population/Biomes, relief, city names or military layers. Hidden units still exist. Alliances as one state and One colour per alliance change the view, not sovereignty. Display choices are remembered in this browser.", chapter: "settings" },
  { id: "modifiers", pause: true, target: "settings", title: "Gameplay settings and menu", objective: "Review the Settings guide before changing game rules.", explanation: "Combat switches Tokens, Fronts and Flow; Pace affects Flow and Speed affects the simulation. Rebellions and Chaos are optional. God mode grants you powers without stopping AI decisions. Army counters changes density. Water bridges changes real crossings and rebuilds the map; Show bridges is visual only. Map size applies on rebuild. Menu also offers restart, snapshots, customisation, Map Studio and Multiplayer. Read first: rebuilding replaces progress.", chapter: "settings" },
  { id: "finish", title: "Beyond the tutorial", objective: "Read victory, continuation, Map Studio and multiplayer in the guide.", explanation: "There is no automatic land-share victory cutoff in this version: choose a conquest goal and keep playing. Losing your country offers switching or spectating in the same world. Multiplayer uses private rooms for 2–4 signed-in players.", chapter: "multiplayer" },
];

/** Cheap observations only; no terrain scans, commands or tutorial-only combat rules. */
export function lessonDone(id: string, g: GameState, ui: TutorialSignals): boolean {
  switch (id) {
    case "start": return g.phase === "play" && !g.spectator;
    case "camera": return ui.camera;
    case "pause": return ui.paused;
    case "war": return [...g.wars.keys()].some((pair) => Math.floor(pair / 4096) === 0 || pair % 4096 === 0);
    case "army": return g.offensives.some((o) => o.from === 0);
    case "court": return ui.court;
    case "city": return g.capitalCities.some((c, id) => id !== 0 && !!c && g.owner[c.cell] === 0) || g.importantCities.some((cities, id) => id !== 0 && cities.some((c) => g.owner[c.cell] === 0));
    case "build": return ui.built || !!g.towns?.some((t) => t.owner === 0) || !!g.missiles?.silos?.some((s) => s.owner === 0) || !!g.missiles?.sams?.some((s) => s.owner === 0);
    case "sea": return g.fleets.some((t) => t.empire === 0) || !!g.tokens?.divisions.some((d) => d.empire === 0 && !!d.ferry);
    case "settings": return ui.settings;
    case "reserve": return !!ui.reserve;
    case "display": return !!ui.display;
    case "alliances": return !!ui.diplomacy || [...g.allies].some((pair) => Math.floor(pair / 4096) === 0 || pair % 4096 === 0);
    case "capitulation": return !!g.pendingTreaty || [...(g.overlord ?? new Map<number, number>())].some(([id, lord]) => id !== 0 && lord === 0);
    default: return false;
  }
}
/** The standalone settings walkthrough reuses the same explanations and observations. */
export const SETTINGS_LESSONS = LESSONS.filter((lesson) => ["pause", "reserve", "settings", "display", "modifiers"].includes(lesson.id));
export function shouldExplain(lesson: Lesson | undefined, phase: GameState["phase"]): boolean {
  return phase === "play" && lesson?.pause === true;
}

/** Preserve a user's pre-existing pause across explanation transitions. */
export function explanationPause(paused: boolean, previous: boolean | null, explaining: boolean): { paused: boolean; previous: boolean | null } {
  if (explaining) return { paused: true, previous: previous ?? paused };
  return { paused: previous ?? paused, previous: null };
}

import { DEV_COMMANDS, type DevCommand } from "./devCommands";

export type ToolsScope = "all" | "shared" | "solo";
export interface ToolsTip { title: string; text: string; keys?: string[] }
export interface ToolsGroup { id: string; title: string; blurb: string; commands: DevCommand[] }

export const TOOLS_OVERVIEW: ToolsTip[] = [
  {
    title: "Unlock & console keys",
    keys: ["/", "T", "Tab", "↑/↓", "Esc"],
    text: "Click the LANDGRAB title ten times within five seconds and enter the Tools code. Access lasts for this browser tab only. Press / for a command, T for the console, Tab to complete commands or country names, Up/Down for history, and Esc to close. Use underscores for multi-word country names, such as Training_Realm.",
  },
  {
    title: "Shared vs solo commands",
    text: "In online matches, shared commands are validated and applied by the host for everyone. Solo-only commands change local controls or view and are disabled online. Tools are cheats—only run them when other players agree.",
  },
  {
    title: "Buffers, partitions & reunification",
    text: "Use /buffer for neutral frontier bands, /partition for a Puppet/Free split, /reunify to merge the twins, /neutralize (alias /unclaim) to release land, and /truce to end fighting for a chosen number of days. Neutral land is reclaimable: a truce prevents war declarations, not colonization. These are immediate sandbox edits, not permanent military exclusion treaties. Country IDs, quoted names and underscore names work; use quotes or underscores before optional numeric arguments. Partition defaults to 30% under you, and truce defaults to 300 days. Spectators must specify an overlord or both truce countries.",
  },
];

const GROUP_DEFS: { id: string; title: string; blurb: string; names: string[] }[] = [
  { id: "console", title: "Console & info", blurb: "Inspect the match and manage console output.", names: ["help", "clear", "list", "stats", "refresh"] },
  { id: "military", title: "Resources & military", blurb: "Adjust manpower, treasury, readiness, forts and strikes.", names: ["troops", "coins", "heal", "forts", "nuke", "missile", "smite", "disarm", "mobilize", "bombard", "paratroop"] },
  { id: "territory", title: "Territory & borders", blurb: "Redraw borders, subjects, revolts and control.", names: ["annex", "tag", "puppet", "liberate", "balkanize", "cleanborders", "revolt", "cede", "dmz", "buffer", "partition", "reunify", "neutralize", "scorchedearth", "rename", "color"] },
  { id: "diplomacy", title: "Diplomacy & treaties", blurb: "Force wars, peace, alliances and AI acceptance.", names: ["war", "peace", "truce", "ally", "break", "worldwar", "worldpeace", "yesman", "coalition", "trust"] },
  { id: "population", title: "Population", blurb: "Population, outbreaks, supply crises and sanctuary.", names: ["pop", "plague", "famine", "refugees"] },
  { id: "leaders", title: "Leaders & court", blurb: "Commission generals, remove rulers and set personalities.", names: ["leader", "assassinate", "traits"] },
  { id: "world", title: "World, time & view", blurb: "Control simulation pace, chaos, god mode and diagnostics.", names: ["day", "speed", "chaos", "god", "observe", "debug", "firstperson", "fps", "freeze"] },
];

const byName = new Map(DEV_COMMANDS.map((c) => [c.name, c] as const));
const groupedNames = new Set(GROUP_DEFS.flatMap((g) => g.names));
const ungrouped = DEV_COMMANDS.filter((c) => !groupedNames.has(c.name));

export const TOOLS_GUIDE_GROUPS: ToolsGroup[] = [
  ...GROUP_DEFS.map((g) => ({
    id: g.id,
    title: g.title,
    blurb: g.blurb,
    commands: g.names.map((n) => byName.get(n)).filter((c): c is DevCommand => Boolean(c)),
  })),
  ...(ungrouped.length ? [{ id: "other", title: "Other commands", blurb: "Additional console commands.", commands: ungrouped }] : []),
];

export function searchToolsGuide(query: string, scope: ToolsScope = "all"): ToolsGroup[] {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return TOOLS_GUIDE_GROUPS.flatMap((group) => {
    const commands = group.commands.filter((c) => {
      if (scope === "shared" && c.soloOnly) return false;
      if (scope === "solo" && !c.soloOnly) return false;
      if (!words.length) return true;
      const hay = `${group.title} ${c.name} ${c.usage} ${c.description} ${c.example} ${(c.aliases ?? []).join(" ")}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
    return commands.length ? [{ ...group, commands }] : [];
  });
}
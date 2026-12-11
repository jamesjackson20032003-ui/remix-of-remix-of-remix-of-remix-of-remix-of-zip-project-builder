import { describe, expect, it } from "vitest";
import { DEV_COMMANDS } from "./devCommands";
import { GUIDE, searchGuide } from "./guide";
import { searchToolsGuide, TOOLS_GUIDE_GROUPS } from "./toolsGuide";

describe("Tools guide separation", () => {
  it("keeps the normal game guide free of Tools chapters and slash commands", () => {
    expect(GUIDE.some((c) => c.id === "tools")).toBe(false);
    expect(searchGuide("/worldpeace")).toEqual([]);
    expect(searchGuide("balkanize")).toEqual([]);
  });

  it("covers every Tools command in the separate Tools guide", () => {
    const listed = new Set(TOOLS_GUIDE_GROUPS.flatMap((g) => g.commands.map((c) => c.name)));
    for (const cmd of DEV_COMMANDS) expect(listed.has(cmd.name)).toBe(true);
  });

  it("filters Tools commands by search term, alias and solo/shared scope", () => {
    const byAlias = searchToolsGuide("possess", "all").flatMap((g) => g.commands.map((c) => c.name));
    expect(byAlias).toEqual(["tag"]);

    const shared = searchToolsGuide("", "shared").flatMap((g) => g.commands);
    expect(shared.length).toBeGreaterThan(0);
    expect(shared.every((c) => !c.soloOnly)).toBe(true);

    const solo = searchToolsGuide("", "solo").flatMap((g) => g.commands);
    expect(solo.length).toBeGreaterThan(0);
    expect(solo.every((c) => c.soloOnly)).toBe(true);
  });
});
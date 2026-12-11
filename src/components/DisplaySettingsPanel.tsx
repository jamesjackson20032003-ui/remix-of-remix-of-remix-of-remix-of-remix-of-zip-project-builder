import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { BATTLE_DISPLAY, CLEAN_DISPLAY, COLOURS_ONLY, FULL_DISPLAY, presetOf, type DisplayKey, type DisplaySettings } from "@/game/displaySettings";

// `needs` greys out a switch that only matters while another layer is on.
const GROUPS: { title: string; tab: "map" | "military"; items: { key: DisplayKey; label: string; hint: string; needs?: DisplayKey }[] }[] = [
  {
    title: "Labels & places", tab: "map",
    items: [
      { key: "countryNames", label: "Country names", hint: "Names and flags on each country" },
      { key: "zoomLabels", label: "Labels by zoom", hint: "Hidden far out, flag mid-zoom, name up close", needs: "countryNames" },
      { key: "countryFlagsOnly", label: "Flags instead of names", hint: "Show just the flag, no written name", needs: "countryNames" },
      { key: "countryNamesOnly", label: "Names without flags", hint: "Show just the written name, no flag", needs: "countryNames" },
      { key: "unifiedAlliances", label: "Alliances as one state", hint: "Allies share the leader's flag and faction name" },
      { key: "allianceOneColour", label: "One colour per alliance", hint: "Paint every member in the leader's colour", needs: "unifiedAlliances" },
      { key: "cityMarkers", label: "City markers", hint: "Capital stars, cities and new towns" },
      { key: "capitals", label: "Capitals", hint: "Capital stars, names and markers" },
      { key: "cityNames", label: "City names", hint: "Shown when zoomed in" },
      { key: "citySupplyText", label: "City reserve text", hint: "Troop counts written under cities and capitals" },
    ],
  },
  {
    title: "Military", tab: "military",
    items: [
      { key: "guards", label: "Border guards", hint: "Shields along peaceful borders" },
      { key: "fronts", label: "Front lines & armies", hint: "Fronts, troop numbers, units, fleets, forts" },
      { key: "unitFlags", label: "Flags on units", hint: "Off shows each unit in its plain country colour — much smoother on slow devices" },
      { key: "leaders", label: "Rulers & generals", hint: "Ruler and general units with their legions" },
      { key: "silos", label: "Missile silos", hint: "Launch sites for missiles" },
      { key: "missiles", label: "Missiles & blasts", hint: "Missiles in flight, targets, explosions and craters" },
      { key: "sams", label: "SAM launchers", hint: "Missile defence batteries" },
      { key: "airDefense", label: "Air defence rings", hint: "Radar range around missile defences" },
    ],
  },
  {
    title: "Map look", tab: "map",
    items: [
      { key: "populationDensity", label: "Population density", hint: "Dynamic density; people flee war & missiles" },
      { key: "biomeMap", label: "Biome map", hint: "Show climate and terrain biomes" },
      { key: "politicalUnderlay", label: "Political colours underneath", hint: "Hybrid population and biome views" },
      { key: "borders", label: "Border outlines", hint: "Darker edge between countries" },
      { key: "terrainTint", label: "Terrain texture", hint: "Off gives flat, solid country colours" },
      { key: "relief", label: "Mountain shading", hint: "Raised look on high ground" },
      { key: "shores", label: "Coastlines", hint: "Sandy band along the sea" },
      { key: "unrest", label: "Unrest glow", hint: "Red glow where rebellion is brewing" },
    ],
  },
];

const NAME = new Map(GROUPS.flatMap((g) => g.items.map((i) => [i.key, i.label] as const)));

export function DisplaySettingsPanel({ value, onChange, section = "map", query = "" }: { value: DisplaySettings; onChange: (next: DisplaySettings) => void; section?: "map" | "military"; query?: string }) {
  const preset = presetOf(value);
  const q = query.trim().toLowerCase();
  const groups = GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => q ? `${i.label} ${i.hint}`.toLowerCase().includes(q) : g.tab === section) })).filter((g) => g.items.length);
  const presetBtn = (id: string, label: string, next: Readonly<DisplaySettings>) => <Button size="sm" aria-pressed={preset === id} variant={preset === id ? "default" : "outline"} onClick={() => onChange({ ...next })}>{label}</Button>;
  return (
    <div className="flex flex-col gap-3">
      {!q && section === "map" && <>
      <div className="flex flex-col gap-1.5">
        <span className="px-1 text-[10px] uppercase tracking-wider text-muted-foreground">Map mode</span>
        <div className="grid grid-cols-3 gap-1" role="group" aria-label="Map mode">
          <Button size="sm" aria-pressed={!value.populationDensity && !value.biomeMap} variant={!value.populationDensity && !value.biomeMap ? "default" : "outline"} onClick={() => onChange({ ...value, populationDensity: false, biomeMap: false })}>Political</Button>
          <Button size="sm" aria-pressed={value.populationDensity} variant={value.populationDensity ? "default" : "outline"} onClick={() => onChange({ ...value, populationDensity: true, biomeMap: false })}>Population</Button>
          <Button size="sm" aria-pressed={value.biomeMap} variant={value.biomeMap ? "default" : "outline"} onClick={() => onChange({ ...value, populationDensity: false, biomeMap: true })}>Biomes</Button>
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="px-1 text-[10px] uppercase tracking-wider text-muted-foreground">Quick presets</span>
        <div className="grid grid-cols-2 gap-1">
          {presetBtn("full", "Everything", FULL_DISPLAY)}
          {presetBtn("battle", "Battle", BATTLE_DISPLAY)}
          {presetBtn("clean", "Clean", CLEAN_DISPLAY)}
          {presetBtn("colours", "Colours only", COLOURS_ONLY)}
        </div>
        {preset === "custom" && <span className="px-1 text-[11px] text-muted-foreground">Custom mix</span>}
      </div>
      </>}
      {q && !groups.length && <span className="px-1 text-sm text-muted-foreground">No setting matches “{query}”.</span>}
      {groups.map((group) => (
        <div key={group.title} className="flex flex-col gap-1.5 border-t border-border pt-2">
          <span className="px-1 text-[10px] uppercase tracking-wider text-muted-foreground">{group.title}</span>
          {group.items.map((item) => (
            <label key={item.key} className={`flex items-center justify-between gap-3 text-sm ${item.needs ? "pl-3" : ""} ${item.needs && !value[item.needs] ? "opacity-50" : ""}`}>
              <span className="flex flex-col leading-tight">
                {item.label}
                <span className="text-[11px] text-muted-foreground">{item.needs && !value[item.needs] ? `Turn on ${NAME.get(item.needs)} first` : item.hint}</span>
              </span>
              <Switch aria-label={item.label} disabled={item.needs ? !value[item.needs] : false} checked={value[item.key]} onCheckedChange={(on) => {
                const next = { ...value, [item.key]: on };
                if (item.key === "populationDensity" && on) next.biomeMap = false;
                if (item.key === "biomeMap" && on) next.populationDensity = false;
                onChange(next);
              }} />
            </label>
          ))}
        </div>
      ))}
      {!q && <Button size="sm" variant="ghost" onClick={() => { const next = { ...value }; for (const g of GROUPS) if (g.tab === section) for (const i of g.items) next[i.key] = FULL_DISPLAY[i.key]; onChange(next); }}>Reset this tab to default</Button>}
    </div>
  );
}

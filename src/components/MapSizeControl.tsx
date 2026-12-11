import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { CONFIG } from "@/game/config";
import { MAP_SCALE_MAX, MAP_SCALE_MIN, MAP_SCALE_SLOW, clampMapScale } from "@/game/mapSize";

/** Map size slider (1x-20x the standard land area). Applying restarts the game on a bigger or smaller world. */
export function MapSizeControl({ confirm }: { confirm: (o: { title: string; description: string; confirmLabel: string }) => Promise<boolean> }) {
  const current = CONFIG.mapScale;
  const [value, setValue] = useState(current);
  const changed = value !== current;
  const apply = async () => {
    const ok = await confirm({
      title: `Restart at ${value}× map size?`,
      description: value > MAP_SCALE_SLOW
        ? "Changing the map size restarts the game. Very big maps take longer to load and can be slow, especially on phones."
        : "Changing the map size restarts the game.",
      confirmLabel: "Restart with new size",
    });
    if (!ok) return;
    try { localStorage.setItem("landgrab.mapScale", String(value)); localStorage.removeItem("landgrab.mapDetail"); } catch { /* storage blocked */ }
    location.reload();
  };
  return (
    <div className="flex flex-col gap-2 border-t border-border pt-2">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span>Map size</span>
        <span className="tabular-nums font-medium" aria-live="polite">{value}×</span>
      </div>
      <Slider aria-label="Map size" min={MAP_SCALE_MIN} max={MAP_SCALE_MAX} step={1} value={[value]}
        onValueChange={([v]) => setValue(clampMapScale(v ?? current))} />
      <div className="flex justify-between text-[10px] text-muted-foreground"><span>{MAP_SCALE_MIN}×</span><span>{MAP_SCALE_MAX}×</span></div>
      {value > MAP_SCALE_SLOW && <p className="text-[11px] text-muted-foreground">Big maps load slower and may lag on phones.</p>}
      {changed && (
        <div className="flex gap-1.5">
          <Button size="sm" className="flex-1" onClick={apply}>Apply {value}× (restarts)</Button>
          <Button size="sm" variant="outline" onClick={() => setValue(current)}>Cancel</Button>
        </div>
      )}
    </div>
  );
}

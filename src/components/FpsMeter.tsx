import { useEffect, useState } from "react";
import type { FrameReport, FrameStats } from "@/game/viewport";

/** Small live readout of frame rate and where each frame's time goes. */
export function FpsMeter({ stats }: { stats: FrameStats }) {
  const [r, setR] = useState<FrameReport | null>(null);
  useEffect(() => {
    const id = window.setInterval(() => setR(stats.report()), 500);
    return () => window.clearInterval(id);
  }, [stats]);
  if (!r) return null;
  const tone = r.fps >= 50 ? "text-primary" : r.fps >= 30 ? "text-foreground" : "text-destructive";
  const ms = (k: string) => (r.phases[k] ?? 0).toFixed(1);
  return (
    <div
      aria-label="Frame rate"
      className="pointer-events-none absolute right-2 top-28 z-20 rounded-md border border-border bg-popover/90 px-2 py-1 font-mono text-[10px] leading-tight text-popover-foreground shadow-md"
    >
      <div className={`text-xs font-semibold ${tone}`}>{Math.round(r.fps)} FPS</div>
      <div>frame {r.avgMs.toFixed(1)}ms · worst {r.worstMs.toFixed(0)}ms</div>
      <div>janky {(r.jank * 100).toFixed(0)}% · drawn {(r.cells / 1000).toFixed(0)}k cells</div>
      <div className="text-muted-foreground">sim {ms("sim")} · paint {ms("paint")} · blit {ms("blit")}</div>
      <div className="text-muted-foreground">labels {ms("labels")} · fx {ms("overlay")}</div>
    </div>
  );
}

import { useEffect, useRef } from "react";
import { Map, Minus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CELL_M } from "@/game/walkWorld";
import { LAND, type Terrain } from "@/game/terrain";
import type { GameState } from "@/game/state";

export function walkMapImage(game: GameState, terrain: Terrain): HTMLCanvasElement {
  const map = document.createElement("canvas");
  map.width = terrain.w; map.height = terrain.h;
  const ctx = map.getContext("2d");
  if (!ctx) return map;
  const image = ctx.createImageData(map.width, map.height);
  for (let i = 0; i < terrain.w * terrain.h; i++) {
    const col = terrain.terrain[i] !== LAND ? [47, 115, 166] : game.empires[game.owner[i]]?.color ?? [150, 150, 140];
    image.data.set([col[0], col[1], col[2], 255], i * 4);
  }
  ctx.putImageData(image, 0, 0);
  return map;
}

export function WalkMinimap({ game, terrain, pos, heading, open, onToggle, onPick }: {
  game: GameState; terrain: Terrain; pos: { x: number; z: number }; heading: () => number;
  open: boolean; onToggle: () => void; onPick: (x: number, y: number) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = canvas.current, ctx = c?.getContext("2d");
    if (!c || !ctx || !open) return;
    let atlas = walkMapImage(game, terrain), atlasTick = game.tick;
    // Position updates at 10 Hz; political ownership refreshes every twenty simulation days.
    const draw = () => {
      if (game.tick - atlasTick >= 20) { atlas = walkMapImage(game, terrain); atlasTick = game.tick; }
      const w = c.width, h = c.height;
      ctx.imageSmoothingEnabled = false; ctx.drawImage(atlas, 0, 0, w, h);
      ctx.fillStyle = "#fff";
      for (const city of terrain.capitalCities ?? []) if (city) {
        ctx.fillRect(city.x / terrain.w * w - 1, city.y / terrain.h * h - 1, 2, 2);
      }
      const x = pos.x / CELL_M / terrain.w * w, y = pos.z / CELL_M / terrain.h * h;
      ctx.save(); ctx.translate(x, y); ctx.rotate(-heading());
      ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(5, 5); ctx.lineTo(0, 2); ctx.lineTo(-5, 5); ctx.closePath();
      ctx.fillStyle = "#fff"; ctx.strokeStyle = "#15202b"; ctx.lineWidth = 2; ctx.fill(); ctx.stroke(); ctx.restore();
      c.dataset["position"] = `${Math.round(pos.x)},${Math.round(pos.z)}`;
    };
    draw(); const id = window.setInterval(draw, 100);
    return () => window.clearInterval(id);
  }, [game, terrain, pos, heading, open]);
  return <div className="absolute bottom-4 left-3 overflow-hidden rounded-md border border-border bg-background/95 text-foreground">
    <Button size="sm" variant="ghost" className="w-full justify-between" onClick={onToggle} aria-label={open ? "Collapse minimap" : "Show minimap"} title={open ? "Collapse minimap" : "Show minimap"}>
      <Map /><span>Minimap</span>{open && <Minus />}
    </Button>
    {open && <canvas ref={canvas} width={192} height={Math.max(70, Math.round(192 * terrain.h / terrain.w))} aria-label="Walk minimap" className="block max-h-36 w-36 cursor-crosshair sm:w-48" onClick={(e) => {
      const r = e.currentTarget.getBoundingClientRect(); onPick((e.clientX - r.left) / r.width * terrain.w, (e.clientY - r.top) / r.height * terrain.h);
    }} />}
  </div>;
}
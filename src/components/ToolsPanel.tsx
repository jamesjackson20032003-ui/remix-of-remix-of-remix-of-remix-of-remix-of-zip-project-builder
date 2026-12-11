import { BookOpen, Coins, Flame, Handshake, Play, Shield, Swords, Terminal, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { GameState } from "@/game/state";

export function ToolsPanel({ game, online, onCommand, onGuide }: { game: GameState | null; online: boolean; onCommand: (command: string) => void; onGuide: () => void }) {
  const alive = game?.empires.filter((e) => e.alive && e.cells > 0).length ?? 0;
  const quick = [
    { label: "+100k troops", command: "/troops 100k", icon: Users, solo: false },
    { label: "+50k coins", command: "/coins 50k", icon: Coins, solo: false },
    { label: "Full supply", command: "/heal", icon: Shield, solo: false },
    { label: "World peace", command: "/worldpeace", icon: Handshake, solo: false },
    { label: "World war", command: "/worldwar", icon: Swords, solo: false },
    { label: "Chaos on", command: "/chaos on", icon: Flame, solo: false },
    { label: "Advance 30 days", command: "/day 30", icon: Play, solo: false },
    { label: "God mode", command: "/god", icon: Terminal, solo: true },
  ];
  return <div className="flex flex-col gap-3 text-left">
    <div className="rounded-md border border-primary/40 bg-primary/10 p-3"><div className="flex items-center gap-2 font-semibold text-primary"><Terminal className="size-4" />Tools unlocked</div><p className="mt-1 text-xs text-muted-foreground">Available for this browser tab. Press <kbd className="rounded border border-border px-1">/</kbd> anywhere to open the console.</p></div>
    <div className="grid grid-cols-3 gap-2 rounded-md border border-border p-3 text-center text-xs"><div><strong className="block text-lg text-primary">{game?.tick ?? 0}</strong>day</div><div><strong className="block text-lg text-primary">{alive}</strong>countries</div><div><strong className="block text-lg text-primary">{game?.tokens?.divisions.length ?? 0}</strong>divisions</div></div>
    <div className="grid grid-cols-2 gap-1.5">{quick.filter((q) => !online || !q.solo).map((q) => <Button key={q.command} variant="outline" size="sm" onClick={() => onCommand(q.command)}><q.icon />{q.label}</Button>)}</div>
    <Button onClick={() => onCommand("")}><Terminal />Open command console</Button>
    <Button variant="outline" onClick={onGuide}><BookOpen />Tools command guide</Button>
    <p className="text-xs leading-relaxed text-muted-foreground">Online commands are sent to the host and applied to the shared world. Country switching, speed and local display commands stay solo-only.</p>
  </div>;
}

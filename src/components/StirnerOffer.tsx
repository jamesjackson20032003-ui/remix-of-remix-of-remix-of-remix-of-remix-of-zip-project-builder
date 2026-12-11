import { Star } from "lucide-react";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";
import { hireStirner, refuseStirner, stirnerCost } from "@/game/leaders";
import { TRAITS } from "@/game/leaderTraits";
import { STIRNER_PORTRAIT } from "@/game/portraits";
import type { GameState } from "@/game/state";

const troops = (v: number) => (v >= 10000 ? `${Math.round(v / 1000)}k` : v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(Math.round(v)));

/** The wandering Max Stirner offers his sword while he stands on the player's land. */
export function StirnerOffer({ game, onResult }: { game: GameState; onResult: (text: string) => void }) {
  const n = game.leaders?.stirner?.nomad;
  if (!n) return null;
  const cost = stirnerCost(game, 0);
  const have = game.empires[0]?.troops ?? 0;
  const pass = () => { const t = refuseStirner(game); if (t) onResult(t); };
  return <Dialog open onOpenChange={(open) => { if (!open) pass(); }}>
    <DialogContent className="game-root w-[calc(100%_-_2rem)] max-w-sm rounded-lg p-5">
      <DialogHeader className="items-center text-center">
        <img src={STIRNER_PORTRAIT} alt="Portrait of Max Stirner" width={112} height={112} className="mb-2 size-28 rounded-full border-2 border-primary object-cover object-top" />
        <DialogTitle className="text-xl">Hire {n.name}?</DialogTitle>
        <DialogDescription>
          A wandering field marshal stands on your land and offers you his corps. He serves no state — only himself — and if his corps is broken he will wander off again.
        </DialogDescription>
      </DialogHeader>
      <div className="flex items-center justify-center gap-0.5" aria-label={`${n.stars} of 3 stars`}>
        {[1, 2, 3].map((k) => <Star key={k} className={`size-4 ${k <= n.stars ? "fill-primary text-primary" : "text-muted-foreground/50"}`} />)}
      </div>
      <ul className="grid gap-2">
        {n.traits.map((t) => <li key={t} className="rounded-md border border-border p-2 text-sm">
          <div className="font-semibold">{TRAITS[t].label}</div>
          <div className="text-xs text-muted-foreground">{TRAITS[t].blurb}</div>
        </li>)}
      </ul>
      <p className="text-center text-sm">Cost: <span className="font-semibold tabular-nums">{troops(cost)}</span> troops <span className="text-muted-foreground">(you have {troops(have)})</span></p>
      <DialogFooter className="flex-row gap-2 sm:justify-center">
        <Button variant="outline" className="flex-1" onClick={pass}>Send him on</Button>
        <Button className="flex-1" disabled={have < cost} onClick={() => onResult(hireStirner(game, 0))}>Hire him</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}

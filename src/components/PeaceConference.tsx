import { useState } from "react";
import { Check, HeartHandshake, Swords } from "lucide-react";
import { Button } from "./ui/button";
import { Checkbox } from "./ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";
import { LAND_TERMS, puppetName, freeName, PEACE_TERMS, TERM_LABELS, peaceAcceptance, peaceScore, signPeace, termCost, type PeaceTerm } from "@/game/peace";
import type { GameState } from "@/game/state";

export function PeaceConference({ game, victor, loser, onClose, onResult, act }: {
  game: GameState; victor: number; loser: number; onClose: () => void; onResult: (text: string) => void;
  act?: (terms: PeaceTerm[]) => void;
}) {
  const [terms, setTerms] = useState<PeaceTerm[]>([]);
  const [feedback, setFeedback] = useState("");
  const [score] = useState(() => peaceScore(game, victor, loser));
  const spent = terms.reduce((n, term) => n + termCost(term, score.occupied, score.land), 0);
  const enemy = game.empires[loser];
  if (!enemy) return null;
  const sign = () => {
    if (act) { act(terms); onClose(); return; }
    const text = signPeace(game, victor, loser, terms);
    onResult(text); setFeedback(text);
    if (text.includes("sign ")) onClose();
  };
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="game-root max-h-[90dvh] max-w-md overflow-y-auto">
      <DialogHeader><DialogTitle>Peace conference</DialogTitle><DialogDescription>{game.empires[victor]?.name} · {enemy.name}</DialogDescription></DialogHeader>
      <div className="flex items-baseline justify-between border-y border-border py-3"><span className="font-semibold">War score</span><span className="text-xl font-bold tabular-nums">{spent} / {score.score}</span></div>
      <dl className="grid grid-cols-3 gap-2 text-center text-xs text-muted-foreground"><div><dt>Occupation</dt><dd className="font-semibold text-foreground">{score.land}/50</dd></div><div><dt>Capital</dt><dd className="font-semibold text-foreground">{score.capital}/40</dd></div><div><dt>Loss advantage</dt><dd className="font-semibold text-foreground">{score.casualties}/10</dd></div></dl>
      <div className="divide-y divide-border">{PEACE_TERMS.map((term) => {
        const cost = termCost(term, score.occupied, score.land), selected = terms.includes(term);
        const disabled = enemy.isPlayer || (LAND_TERMS.includes(term) && !score.occupied) || (term === "partition" && score.occupied < 3) || (!selected && (spent + cost > score.score || (term !== "puppet" && terms.includes("puppet")) || (LAND_TERMS.includes(term) && terms.some((t) => t !== term && LAND_TERMS.includes(t)))));
        return <label key={term} className={`flex items-start gap-3 py-3 ${disabled ? "opacity-50" : "cursor-pointer"}`}>
          <Checkbox aria-label={TERM_LABELS[term]} checked={selected} disabled={disabled} onCheckedChange={(on) => setTerms(on ? term === "puppet" ? [term] : [...terms, term] : terms.filter((t) => t !== term))} />
          <span className="min-w-0 flex-1 text-sm"><span className="font-semibold">{TERM_LABELS[term]}</span><span className="mt-1 block text-xs text-muted-foreground">{term === "land" ? `${score.occupied} occupied territories` : term === "reparations" ? "20% of income and recruitment · 300 days" : term === "demilitarize" ? "50% troop cap · 300-day non-aggression" : term === "liberate" ? "Independent subjects; existing alliances dissolved" : term === "puppet" ? "Separate country under your overlordship" : term === "buffer" ? `${score.occupied} territories become neutral; forts razed` : `${puppetName(enemy.name)} under you · ${freeName(enemy.name)} stays independent`}</span></span>
          <span className="text-sm tabular-nums">{cost}</span>
        </label>;
      })}</div>
      {terms.length > 0 && !enemy.isPlayer && (() => { const a = peaceAcceptance(game, victor, loser, terms); return <p className={`text-sm font-medium ${a.accept ? "text-emerald-500" : "text-destructive"}`}>{a.accept ? `${enemy.name} is likely to accept` : a.reason}</p>; })()}
      {feedback && <p role="status" className="text-sm text-muted-foreground">{feedback}</p>}
      <Button disabled={spent > score.score} onClick={sign}>{terms.length ? <Check /> : <HeartHandshake />}{terms.length ? "Sign treaty" : "White peace (0 points)"}</Button>
      <Button variant="outline" onClick={() => { if (game.pendingTreaty?.victor === victor && game.pendingTreaty.loser === loser && !act) delete game.pendingTreaty; onClose(); }}><Swords />Reject offer & fight on</Button>
    </DialogContent>
  </Dialog>;
}
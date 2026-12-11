import { Crown, Flag, Handshake, Mail, Swords, X } from "lucide-react";
import { Button } from "./ui/button";
import type { GameEvent } from "@/game/events";
import { STIRNER_PORTRAIT } from "@/game/portraits";

export function EventNotifications({ event, onDismiss, onReview }: { event: GameEvent | undefined; onDismiss: () => void; onReview?: (country: number) => void }) {
  if (!event) return null;
  const Icon = event.type === "war" ? Swords : event.type === "proposal" ? Mail : event.type === "treaty" || event.type === "peace" ? Handshake : event.type === "leader" ? Crown : Flag;
  const from = event.type === "proposal" ? event.countries[0]?.id : undefined;
  return <section role="status" aria-live="polite" aria-atomic="true" className="pointer-events-auto relative z-20 min-w-0 w-full max-w-full flex-1 rounded-lg border border-border bg-popover p-3 text-popover-foreground shadow-lg">
    <div className="flex items-start gap-2">
      {event.type === "leader" && event.title.includes("Max Stirner")
        ? <img src={STIRNER_PORTRAIT} alt="Portrait of Max Stirner" width={40} height={40} className="size-10 shrink-0 rounded-full border border-primary object-cover object-top" />
        : <Icon className="mt-1 size-5 shrink-0 text-primary" />}
      <div className="min-w-0 flex-1">
        <h2 className="break-words text-sm font-semibold">{event.title}</h2>
        <p className="mt-1 break-words text-sm text-muted-foreground">{event.text}</p>
        {from !== undefined && onReview && <Button size="sm" className="mt-3" onClick={() => onReview(from)}>Review offer</Button>}
      </div>
      <Button variant="ghost" size="icon" className="size-7 shrink-0" aria-label="Dismiss event" onClick={onDismiss}><X className="size-4" /></Button>
    </div>
  </section>;
}

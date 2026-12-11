import { Play, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MAX_SAVES, saveDate, type SaveMeta } from "@/game/saveStore";

const ago = (t: number) => {
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

/** A list of saved games (manual saves or recently played) with resume and delete. */
export function SavedGames({ kind, saves, busy, onResume, onDelete }: { kind: SaveMeta["kind"]; saves: SaveMeta[]; busy: string | null; onResume: (id: string) => void; onDelete: (m: SaveMeta) => void }) {
  const list = saves.filter((m) => m.kind === kind);
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-xs text-muted-foreground">
        {kind === "manual" ? `${list.length} of ${MAX_SAVES} saves used. Save from the menu while playing.` : "Each game you play is saved here automatically every 30 seconds."}
      </p>
      {list.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">{kind === "manual" ? "No saved games yet." : "Nothing played yet."}</p>}
      {list.map((m) => (
        <div key={m.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5">
          <Button variant="outline" disabled={busy !== null} className="h-auto min-w-0 justify-start gap-2 py-1.5 text-left" onClick={() => onResume(m.id)}>
            <Play className="shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm">{m.name}</span>
              <span className="block truncate text-[11px] font-normal text-muted-foreground">{busy === m.id ? "Opening…" : `${m.country} · ${saveDate(m)} · ${ago(m.savedAt)}`}</span>
            </span>
          </Button>
          <Button variant="outline" size="icon" aria-label={`Delete ${m.name}`} disabled={busy !== null} onClick={() => onDelete(m)}><Trash2 /></Button>
        </div>
      ))}
    </div>
  );
}

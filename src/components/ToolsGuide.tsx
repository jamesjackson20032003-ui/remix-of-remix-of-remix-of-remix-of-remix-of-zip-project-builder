import { useMemo, useState } from "react";
import { Play, Search, Terminal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { searchToolsGuide, TOOLS_OVERVIEW, type ToolsScope } from "@/game/toolsGuide";

const SCOPES: { id: ToolsScope; label: string }[] = [
  { id: "all", label: "All commands" },
  { id: "shared", label: "Online & solo" },
  { id: "solo", label: "Solo only" },
];

export function ToolsGuide({ online, onClose, onTry }: { online: boolean; onClose: () => void; onTry: (command: string) => void }) {
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<ToolsScope>(online ? "shared" : "all");
  const groups = useMemo(() => searchToolsGuide(query, scope), [query, scope]);
  const total = useMemo(() => groups.reduce((sum, g) => sum + g.commands.length, 0), [groups]);

  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="z-[110] flex h-[85dvh] max-h-[860px] max-w-4xl flex-col gap-3 overflow-hidden border-primary/40 p-4 sm:p-6">
      <header className="pr-8">
        <DialogTitle className="flex items-center gap-2 font-mono text-xl text-primary"><Terminal className="size-5" />Tools command reference</DialogTitle>
        <DialogDescription>Separate reference for console shortcuts and slash commands ({total} shown).</DialogDescription>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-44 flex-1">
          <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
          <Input autoFocus aria-label="Search Tools commands" placeholder="Filter by /command, alias or effect…" className="pl-9 font-mono text-xs sm:text-sm" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div className="flex gap-1" role="group" aria-label="Command scope">
          {SCOPES.map((s) => <Button key={s.id} size="sm" variant={scope === s.id ? "default" : "outline"} onClick={() => setScope(s.id)}>{s.label}</Button>)}
        </div>
      </div>

      <main aria-label="Tools command groups" className="min-h-0 flex-1 space-y-5 overflow-y-auto pr-1">
        {!query.trim() && <section className="grid gap-2 sm:grid-cols-2">
          {TOOLS_OVERVIEW.map((tip) => <div key={tip.title} className="rounded-md border border-primary/30 bg-primary/5 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-semibold text-primary">{tip.title}</h2>{tip.keys && <div className="flex flex-wrap gap-1">{tip.keys.map((k) => <kbd key={k} className="rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[11px]">{k}</kbd>)}</div>}</div>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{tip.text}</p>
          </div>)}
        </section>}

        {groups.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">No matching Tools commands.</p>}

        {groups.map((group) => <section key={group.id} className="space-y-2">
          <div className="border-b border-border pb-1">
            <h2 className="font-mono text-sm font-semibold uppercase tracking-wider text-primary">{group.title}</h2>
            <p className="text-xs text-muted-foreground">{group.blurb}</p>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {group.commands.map((cmd) => {
              const disabledOnline = online && Boolean(cmd.soloOnly);
              return <article key={cmd.name} className="flex flex-col justify-between gap-2 rounded-md border border-border bg-muted/20 p-3">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <code className="font-mono text-xs font-semibold text-foreground">{cmd.usage}</code>
                    <span className={`rounded px-1.5 py-0.5 font-mono text-[10px] uppercase ${cmd.soloOnly ? "bg-muted text-muted-foreground" : "bg-primary/15 text-primary"}`}>{cmd.soloOnly ? "Solo" : "Shared"}</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{cmd.description}</p>
                  {cmd.aliases?.length ? <p className="mt-1 font-mono text-[11px] text-muted-foreground">Aliases: {cmd.aliases.map((a) => `/${a}`).join(", ")}</p> : null}
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2">
                  <code className="truncate font-mono text-[11px] text-muted-foreground">{cmd.example}</code>
                  <Button size="sm" variant="ghost" className="h-7 shrink-0 px-2 font-mono text-xs" disabled={disabledOnline} onClick={() => onTry(cmd.example)}><Play className="size-3" />Try</Button>
                </div>
              </article>;
            })}
          </div>
        </section>)}
      </main>
    </DialogContent>
  </Dialog>;
}
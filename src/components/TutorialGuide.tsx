import { useMemo, useState } from "react";
import { BookOpen, GraduationCap, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { GUIDE, searchGuide } from "@/game/guide";

export function TutorialGuide({ chapter, onClose, onTraining }: { chapter: string; onClose: () => void; onTraining: () => void }) {
  const [active, setActive] = useState(chapter);
  const [query, setQuery] = useState("");
  const results = useMemo(() => query.trim() ? searchGuide(query, GUIDE) : GUIDE.filter((c) => c.id === active), [query, active]);
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="z-[110] flex h-[85dvh] max-h-[850px] max-w-4xl flex-col gap-3 overflow-hidden p-4 sm:p-6">
      <header className="pr-8"><DialogTitle className="flex items-center gap-2 text-xl"><BookOpen className="size-5 text-primary" />Landgrab field guide</DialogTitle><DialogDescription>Rules, commands and settings for the current game.</DialogDescription></header>
      <div className="flex flex-wrap items-center gap-2"><div className="relative min-w-44 flex-1"><Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" /><Input autoFocus aria-label="Search game guide" placeholder="Search court, missiles, settings…" className="pl-9" value={query} onChange={(e) => setQuery(e.target.value)} /></div><Button variant="outline" onClick={onTraining}><GraduationCap />Play tutorial</Button></div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 sm:flex-row">
        <nav aria-label="Guide chapters" className="flex shrink-0 gap-1 overflow-x-auto border-b border-border pb-2 sm:w-52 sm:flex-col sm:overflow-y-auto sm:border-b-0 sm:border-r sm:pr-3">
          {GUIDE.map((c) => <Button key={c.id} variant={active === c.id && !query ? "secondary" : "ghost"} className="h-auto shrink-0 justify-start whitespace-nowrap px-2 py-2 text-left text-xs sm:whitespace-normal" onClick={() => { setActive(c.id); setQuery(""); }} aria-current={active === c.id && !query ? "page" : undefined}>{c.title}</Button>)}
        </nav>
        <main aria-label="Guide articles" className="min-w-0 flex-1 overflow-y-auto pr-2">
          {results.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">No matching topics.</p>}
          {results.map((c) => <section key={c.id} className="mb-6"><h2 className="mb-4 text-lg font-semibold text-primary">{c.title}</h2>{c.entries.map((e) => <article key={e.title} className="mb-4 border-b border-border pb-4"><h3 className="mb-1 text-sm font-semibold">{e.title}</h3><p className="text-sm leading-relaxed text-muted-foreground">{e.text}</p></article>)}</section>)}
        </main>
      </div>
    </DialogContent>
  </Dialog>;
}

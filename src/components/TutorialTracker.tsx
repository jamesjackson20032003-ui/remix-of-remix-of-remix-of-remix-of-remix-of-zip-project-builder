import { useEffect, useRef, useState } from "react";
import { BookOpen, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, GraduationCap, Layers, Play, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LESSONS, lessonDone, shouldExplain, type Lesson, type TutorialSignals } from "@/game/tutorial";
import type { GameState } from "@/game/state";

export function TutorialTracker({ readGame, readSignals, onGuide, onClose, onPause, onSettings, onTarget, lessons = LESSONS }: { readGame: () => GameState | null; readSignals: () => TutorialSignals; onGuide: (chapter: string) => void; onClose: () => void; onPause: (value: boolean) => void; onSettings: () => void; onTarget: (target: Lesson["target"]) => void; lessons?: readonly Lesson[] }) {
  const [step, setStep] = useState(0);
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => { if (window.matchMedia("(max-width: 639px)").matches) setCollapsed(true); }, []);
  const [achieved, setAchieved] = useState<Set<string>>(() => new Set());
  const lesson = lessons[step];
  const [playing, setPlaying] = useState(false);
  const [explaining, setExplaining] = useState(false);
  const termsSeen = useRef(false);
  useEffect(() => {
    if (shouldExplain(lesson, playing ? "play" : "spawn")) {
      onPause(true); setExplaining(true); setCollapsed(false);
    }
    onTarget(lesson?.target);
    return () => { onPause(false); onTarget(undefined); };
  }, [lesson, playing, onPause, onTarget]);
  useEffect(() => {
    const timer = setInterval(() => {
      const g = readGame();
      if (!g) return;
      setPlaying(g.phase === "play");
      if (g.pendingTreaty && !termsSeen.current) {
        termsSeen.current = true;
        const terms = lessons.findIndex((l) => l.id === "capitulation");
        if (terms >= 0) setStep(terms);
      }
      const ids = lessons.filter((l) => lessonDone(l.id, g, readSignals())).map((l) => l.id);
      setAchieved((old) => ids.every((id) => old.has(id)) ? old : new Set([...old, ...ids]));
    }, 400);
    return () => clearInterval(timer);
  }, [readGame, readSignals, lessons]);
  return <aside aria-label="Training objectives" className="hud-panel absolute inset-x-2 bottom-[calc(env(safe-area-inset-bottom)+9rem)] z-30 max-h-[50dvh] overflow-y-auto p-3 sm:inset-x-auto sm:bottom-auto sm:left-3 sm:top-44 sm:w-80 sm:max-h-none sm:overflow-visible">
    <header className="flex items-center gap-2"><GraduationCap className="size-4 shrink-0 text-primary" /><span className="flex-1 text-xs font-semibold">{lesson ? `Training · ${step + 1} / ${lessons.length}` : "Training complete"}</span><Button variant="ghost" size="icon" className="size-7" aria-label={collapsed ? "Expand tutorial" : "Collapse tutorial"} onClick={() => setCollapsed((v) => !v)}>{collapsed ? <ChevronDown /> : <ChevronUp />}</Button><Button variant="ghost" size="icon" className="size-7" aria-label="Close tutorial tracker" onClick={onClose}><X /></Button></header>
    {!collapsed && <>
      <progress aria-label="Lesson progress" max={lessons.length} value={step} className="my-2 h-1 w-full accent-primary" />
      <div className="break-words sm:max-h-[35dvh] sm:overflow-y-auto">
        {lesson ? <><h2 className="mb-1 flex items-center gap-2 text-sm font-semibold">{lesson.title}{achieved.has(lesson.id) && <Check aria-label="Objective achieved" className="size-4 text-primary" />}</h2><p className="text-sm">{lesson.objective}</p><details key={lesson.id} open={lesson.pause} className="mt-2 text-xs leading-relaxed text-muted-foreground"><summary className="cursor-pointer text-primary">Why this matters</summary><p className="pt-2">{lesson.explanation}</p></details></> : <><h2 className="text-sm font-semibold">Your campaign continues</h2><p className="mt-1 text-xs leading-relaxed text-muted-foreground">All lessons reviewed. Keep practising here or choose another map from Menu. You can reopen the guide at any time.</p></>}
      </div>
      {lesson?.pause && <div className="mt-2 flex flex-wrap gap-1"><Button size="sm" variant="secondary" onClick={() => { onPause(false); setExplaining(false); }}><Play />{explaining ? "Resume play" : "Practise"}</Button>{lesson.target === "settings" && <Button size="sm" variant="outline" onClick={onSettings}><Layers />Open Settings</Button>}</div>}
      <footer className="mt-3 flex items-center gap-1"><Button size="icon" variant="outline" className="size-8" aria-label="Previous lesson" disabled={step === 0} onClick={() => setStep((n) => Math.max(0, n - 1))}><ChevronLeft /></Button><Button size="sm" variant="outline" className="flex-1" onClick={() => onGuide(lesson?.chapter ?? "basics")}><BookOpen />Guide</Button>{lesson && <Button size="sm" onClick={() => setStep((n) => Math.min(lessons.length, n + 1))}>{step === lessons.length - 1 ? "Finish" : achieved.has(lesson.id) ? "Next" : "Continue"}<ChevronRight /></Button>}</footer>
    </>}
  </aside>;
}

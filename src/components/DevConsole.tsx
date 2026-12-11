import { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, ChevronDown, Send, Terminal, X } from "lucide-react";
import type { GameState } from "@/game/state";
import { completeDevCommand, DEV_COMMANDS, executeDevCommand, findDevCommand, localDevCommand, normalizeDevInput, type DevEffects, type DevResult } from "@/game/devCommands";
import type { OnlineSession } from "@/multiplayer/session";
import { Button } from "@/components/ui/button";

export interface ConsoleLine { id: number; text: string; error?: boolean; command?: boolean }
const welcome: ConsoleLine[] = [{ id: 0, text: "Tools unlocked for this tab. Press / to command, T to chat, or /help for the guide." }];

export function DevConsole({ game, actor, online, open, initial, onOpen, onClose, onGuide, onEffects }: {
  game: GameState | null; actor: number; online: OnlineSession | null; open: boolean; initial: string;
  onOpen: (initial?: string) => void; onClose: () => void; onGuide: () => void; onEffects: (effects: DevEffects) => void;
}) {
  const [draft, setDraft] = useState("");
  const [lines, setLines] = useState<ConsoleLine[]>(welcome);
  const [history, setHistory] = useState<string[]>([]);
  const [historyAt, setHistoryAt] = useState(-1);
  const [suggestion, setSuggestion] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const wasOpen = useRef(false);
  const logRef = useRef<HTMLDivElement>(null);
  const serial = useRef(1);
  const stateRef = useRef(game); stateRef.current = game;

  useEffect(() => {
    if (open && !wasOpen.current) {
      if (initial) { setDraft(initial.replace(/^\/+/, "")); setSuggestion(""); }
      requestAnimationFrame(() => inputRef.current?.focus());
    } else if (open) requestAnimationFrame(() => inputRef.current?.focus());
    wasOpen.current = open;
  }, [open, initial]);
  useEffect(() => { if (open) logRef.current?.scrollTo({ top: logRef.current.scrollHeight }); }, [lines, open]);
  useEffect(() => {
    if (!online) return;
    const receive = (event: Event) => { const text = (event as CustomEvent<string>).detail; if (text) setLines((old) => [...old.slice(-99), { id: serial.current++, text }]); };
    window.addEventListener("landgrab:tools-result", receive);
    return () => window.removeEventListener("landgrab:tools-result", receive);
  }, [online]);

  const suggestions = useMemo(() => {
    const q = draft.trim().replace(/^\/+/, "").toLowerCase();
    if (!q || q.includes(" ")) return [];
    return DEV_COMMANDS.filter((c) => c.name.startsWith(q) && !(online && c.soloOnly)).slice(0, 5);
  }, [draft, online]);

  const submit = (raw: string) => {
    const text = normalizeDevInput(raw); if (!text || text === "/") return;
    setHistory((old) => [...old.slice(-49), text]); setHistoryAt(-1); setSuggestion("");
    const command = findDevCommand(text.slice(1).split(/\s+/)[0] ?? "");
    if (online && command?.soloOnly) {
      setLines((old) => [...old.slice(-99), { id: serial.current++, text, command: true }, { id: serial.current++, text: `${command.usage} is solo-only in a shared match.`, error: true }]);
      setDraft(""); return;
    }
    setLines((old) => [...old.slice(-99), { id: serial.current++, text, command: true }]);
    const local = localDevCommand(text, stateRef.current);
    if (local) {
      if (local.clear) setLines([]);
      else if (local.text) setLines((old) => [...old.slice(-99), { id: serial.current++, text: local.text, ...(local.error ? { error: true } : {}) }]);
    } else if (online) {
      online.send({ type: "tools", command: text });
      setLines((old) => [...old.slice(-99), { id: serial.current++, text: "Sent to the host…" }]);
    } else if (stateRef.current) {
      const result: DevResult = executeDevCommand(stateRef.current, actor, text);
      if (result.clear) setLines([]); else if (result.text) setLines((old) => [...old.slice(-99), { id: serial.current++, text: result.text, ...(result.error ? { error: true } : {}) }]);
      if (result.effects) onEffects(result.effects);
    } else setLines((old) => [...old.slice(-99), { id: serial.current++, text: "The map is still loading.", error: true }]);
    setDraft("");
  };

  const keyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Tab") {
      e.preventDefault();
      const next = suggestion || completeDevCommand(draft, stateRef.current).replace(/^\/+/, "");
      if (next && next !== draft) { setDraft(next); setSuggestion(""); }
      else if (suggestions.length) setSuggestion(suggestions.map((s) => s.usage).join("   "));
    } else if (e.key === "ArrowUp") {
      e.preventDefault(); if (!history.length) return;
      const at = historyAt < 0 ? history.length - 1 : Math.max(0, historyAt - 1); setHistoryAt(at); setDraft(history[at] ?? "");
    } else if (e.key === "ArrowDown") {
      e.preventDefault(); if (historyAt < 0) return;
      const at = historyAt + 1; if (at >= history.length) { setHistoryAt(-1); setDraft(""); } else { setHistoryAt(at); setDraft(history[at] ?? ""); }
    } else if (e.key === "Escape") { e.preventDefault(); onClose(); }
  };

  if (!open) return null;
  return <section aria-label="Tools console" className="pointer-events-auto absolute inset-x-2 bottom-2 z-[90] mx-auto flex max-h-[46dvh] w-auto max-w-3xl flex-col overflow-hidden rounded-md border border-primary/50 bg-background/95 font-mono text-xs shadow-2xl backdrop-blur-md sm:inset-x-auto sm:bottom-4 sm:left-4 sm:w-[42rem]">
    <header className="flex items-center gap-2 border-b border-border px-3 py-2 text-primary"><Terminal className="size-4" /><strong className="tracking-wide">Tools</strong><span className="text-muted-foreground">{online ? "shared match · host applies commands" : "this tab"}</span><div className="ml-auto flex gap-1"><Button variant="ghost" size="icon" aria-label="Open Tools guide" onClick={onGuide}><BookOpen /></Button><Button variant="ghost" size="icon" aria-label="Close Tools console" onClick={onClose}><X /></Button></div></header>
    <div ref={logRef} role="log" aria-live="polite" aria-label="Tools output" className="min-h-24 flex-1 overflow-y-auto whitespace-pre-wrap break-words px-3 py-2 leading-relaxed">
      {lines.map((line) => <div key={line.id} className={line.error ? "text-destructive" : line.command ? "text-foreground" : "text-primary"}>{line.command ? "> " : ""}{line.text}</div>)}
    </div>
    {suggestion && <div className="border-t border-border px-3 py-1 text-muted-foreground">{suggestion}</div>}
    <form className="flex items-center gap-1 border-t border-border p-1.5" onSubmit={(e) => { e.preventDefault(); submit(draft); }}>
      <span aria-hidden="true" className="pl-1 text-primary">/</span>
      <input ref={inputRef} aria-label="Tools command" autoCapitalize="off" autoComplete="off" autoCorrect="off" spellCheck={false} maxLength={240} value={draft.replace(/^\/+/, "")} onChange={(e) => { setDraft(e.target.value.replace(/^\/+/, "")); setSuggestion(""); }} onKeyDown={keyDown} placeholder="help" className="min-w-0 flex-1 bg-transparent px-1 py-2 font-mono text-sm text-foreground outline-none placeholder:text-muted-foreground" />
      <Button type="button" variant="ghost" size="icon" aria-label="Complete command" onClick={() => setDraft(completeDevCommand(draft, stateRef.current).replace(/^\/+/, ""))}><ChevronDown /></Button><Button type="submit" size="icon" aria-label="Run Tools command" disabled={!draft.trim()}><Send /></Button>
    </form>
  </section>;
}

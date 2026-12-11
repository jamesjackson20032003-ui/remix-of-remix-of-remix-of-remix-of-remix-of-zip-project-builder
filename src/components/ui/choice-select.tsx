import { useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export interface Choice<T extends string | number> {
  value: T;
  label: string;
  /** Muted text after the label, e.g. "(you)" or a troop count. */
  hint?: string | undefined;
  icon?: ReactNode;
  /** Indent level for trees such as colonies. */
  depth?: number | undefined;
}

interface ChoiceSelectProps<T extends string | number> {
  value: T;
  options: readonly Choice<T>[];
  onChange: (value: T) => void;
  /** Accessible name of the button. */
  label: string;
  /** Shown when no option matches the value. */
  placeholder?: string | undefined;
  /** Show a search box; defaults to on for lists longer than 12. */
  searchable?: boolean | undefined;
  size?: "sm" | "md";
  className?: string | undefined;
  disabled?: boolean | undefined;
}

const fold = (t: string) => t.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Themed dropdown that replaces the device's own pickers (phone wheels, desktop menus) with an in-game list. */
export function ChoiceSelect<T extends string | number>({ value, options, onChange, label, placeholder, searchable, size = "md", className, disabled }: ChoiceSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const current = options.find((o) => o.value === value);
  const withSearch = searchable ?? options.length > 12;
  const shown = useMemo(() => {
    const q = fold(query.trim());
    return q ? options.filter((o) => fold(`${o.label} ${o.hint ?? ""}`).includes(q)) : options;
  }, [options, query]);

  const openChange = (next: boolean) => {
    setOpen(next);
    if (next) { setQuery(""); setActive(Math.max(0, options.findIndex((o) => o.value === value))); }
  };
  const pick = (o: Choice<T>) => { setOpen(false); if (o.value !== value) onChange(o.value); };
  const move = (i: number) => {
    const n = Math.max(0, Math.min(shown.length - 1, i));
    setActive(n);
    listRef.current?.querySelector<HTMLElement>(`[data-index="${n}"]`)?.scrollIntoView?.({ block: "nearest" });
  };
  const keys = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); move(active + 1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); move(active - 1); }
    else if (e.key === "Home") { e.preventDefault(); move(0); }
    else if (e.key === "End") { e.preventDefault(); move(shown.length - 1); }
    else if (e.key === "Enter") { e.preventDefault(); const o = shown[active]; if (o) pick(o); }
  };

  return (
    <Popover open={open} onOpenChange={openChange}>
      <PopoverTrigger asChild>
        <button type="button" role="combobox" aria-label={label} aria-expanded={open} aria-haspopup="listbox" aria-controls={open ? id : undefined} disabled={disabled}
          className={cn("flex min-w-0 items-center justify-between gap-1.5 rounded-md border border-border bg-background text-left transition hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50",
            size === "sm" ? "h-7 px-2 text-xs" : "h-8 px-2.5 text-sm", className)}>
          <span className={cn("flex min-w-0 items-center gap-1.5 truncate", !current && "text-muted-foreground")}>
            {current?.icon}
            <span className="truncate">{current ? current.label : placeholder ?? label}</span>
            {current?.hint && <span className="truncate text-muted-foreground">{current.hint}</span>}
          </span>
          <ChevronDown className="size-3.5 shrink-0 opacity-60" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" collisionPadding={8} onKeyDown={keys}
        onOpenAutoFocus={(e) => { e.preventDefault(); (searchRef.current ?? listRef.current)?.focus(); requestAnimationFrame(() => move(Math.max(0, options.findIndex((o) => o.value === value)))); }}
        className="z-[110] flex max-h-[min(22rem,var(--radix-popover-content-available-height))] w-[max(var(--radix-popover-trigger-width),11rem)] max-w-[calc(100vw-1rem)] flex-col gap-1 p-1">
        {withSearch && (
          <label className="flex shrink-0 items-center gap-1.5 rounded-md border border-border px-2">
            <Search className="size-3.5 text-muted-foreground" />
            <input ref={searchRef} aria-label={`Search ${label.toLowerCase()}`} placeholder="Search…" value={query}
              onChange={(e) => { setQuery(e.target.value); setActive(0); }}
              className="h-8 min-w-0 flex-1 bg-transparent text-sm outline-none" />
          </label>
        )}
        <div ref={listRef} id={id} role="listbox" aria-label={label} tabIndex={-1} className="min-h-0 flex-1 overflow-y-auto outline-none">
          {shown.map((o, i) => {
            const selected = o.value === value;
            return (
              <button key={String(o.value)} type="button" role="option" aria-selected={selected} data-index={i}
                onClick={() => pick(o)} onPointerMove={() => setActive(i)}
                className={cn("flex w-full items-center gap-1.5 rounded px-2 py-1.5 text-left text-sm", i === active && "bg-accent text-accent-foreground", selected && "font-semibold")}
                style={o.depth ? { paddingLeft: `${0.5 + o.depth * 0.9}rem` } : undefined}>
                <Check className={cn("size-3.5 shrink-0", selected ? "opacity-100" : "opacity-0")} />
                {o.icon}
                <span className="min-w-0 flex-1 truncate">{o.label}</span>
                {o.hint && <span className="shrink-0 text-xs text-muted-foreground">{o.hint}</span>}
              </button>
            );
          })}
          {!shown.length && <p className="px-2 py-3 text-center text-xs text-muted-foreground">Nothing matches</p>}
        </div>
      </PopoverContent>
    </Popover>
  );
}

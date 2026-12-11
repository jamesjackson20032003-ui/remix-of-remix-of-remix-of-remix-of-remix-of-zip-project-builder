import { useState } from "react";
import type { Empire } from "@/game/state";
import type { Flag as FlagData } from "@/game/flags";
import { trimmedSrc } from "@/game/flagTrim";
import { Flag } from "lucide-react";

// Keep the million-cell GameState out of React props: development render tooling
// recursively diffs props and otherwise stalls on every map with country badges.
export function CountryFlag({ flag, empire, large = false }: { flag: FlagData; empire: Empire; large?: boolean }) {
  const dimensions = large ? "h-16 w-24" : "h-4 w-6";
  if (!flag.src) return <span title="Historical flag not verified" aria-label={`${empire.name}: historical flag unavailable`} className={`${dimensions} flex shrink-0 items-center justify-center border border-border bg-muted text-muted-foreground`}><Flag className={large ? "size-8" : "size-3"} /></span>;
  return <FlagImage key={`${flag.key}|${flag.src}`} sources={[flag.src, ...(flag.fallbacks ?? [])]} alt={`${empire.name} flag`} title={flag.kind === "generated" ? "Randomised flag" : empire.flagIdentity ?? empire.name} className={`${dimensions} shrink-0 object-contain`} />;
}

/** Tries each source in turn (local file, offline bundle, FlagCDN, heraldry) when one fails to load,
 *  and crops transparent padding so inset library flags fill the badge. */
export function FlagImage({ sources, alt, title, className, loading }: { sources: string[]; alt: string; title?: string; className: string; loading?: "lazy" }) {
  const [index, setIndex] = useState(0);
  const [trimmed, setTrimmed] = useState<string | null>(null);
  const src = sources[Math.min(index, sources.length - 1)];
  return <img src={trimmed ?? src} alt={alt} title={title} loading={loading} decoding="async" className={className}
    onLoad={(ev) => { if (!trimmed) { const t = trimmedSrc(ev.currentTarget); if (t !== src) setTrimmed(t); } }}
    onError={() => { setTrimmed(null); setIndex((i) => Math.min(i + 1, sources.length - 1)); }} />;
}

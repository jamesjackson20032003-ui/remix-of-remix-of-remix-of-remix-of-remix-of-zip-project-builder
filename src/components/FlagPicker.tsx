import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { OPENFRONT_CREDIT, flagLibrary } from "@/game/flags";
import { FlagImage } from "./CountryFlag";
import { FlagImageUpload } from "./FlagImageUpload";
import type { UploadedFlagImage } from "@/game/flagImage";

const PAGE = 60;
const fold = (text: string) => text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const SORTED = flagLibrary();
const REGIONS = [...new Set(SORTED.map((f) => f.region))].sort();
const COUNTS = SORTED.reduce((m, f) => m.set(f.region, (m.get(f.region) ?? 0) + 1), new Map<string, number>());

/** Searchable grid over every flag (OpenFront, Wikimedia, designed); images load only when scrolled into view. */
export function FlagPicker({ current, onPick, onCancel, onUpload }: { current?: string | undefined; onPick: (asset: string) => void; onCancel: () => void; onUpload?: (image: UploadedFlagImage) => void }) {
  const [query, setQuery] = useState("");
  const [region, setRegion] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const matches = useMemo(() => {
    const q = fold(query.trim());
    return SORTED.filter((f) => (!region || f.region === region) && (!q || fold(f.name).includes(q)));
  }, [query, region]);
  return (
    <div className="flex min-h-0 flex-col gap-2">
      {onUpload && <FlagImageUpload label="Upload flag image" onUpload={onUpload} />}
      <div className="flex gap-2">
        <input autoFocus aria-label="Search flags" placeholder={`Search ${SORTED.length} flags`} value={query}
          onChange={(ev) => { setQuery(ev.target.value); setLimit(PAGE); }}
          className="min-w-0 flex-1 rounded-md border border-border bg-background px-2 py-1 text-sm" />
        <ChoiceSelect label="Flag region" value={region} onChange={(r) => { setRegion(r); setLimit(PAGE); }} className="w-32"
          options={[{ value: "", label: "All regions", hint: String(SORTED.length) }, ...REGIONS.map((r) => ({ value: r, label: r, hint: String(COUNTS.get(r) ?? 0) }))]} />
      </div>
      <p className="text-xs text-muted-foreground">{matches.length} flag{matches.length === 1 ? "" : "s"}</p>
      <div className="grid max-h-[50dvh] grid-cols-3 gap-1.5 overflow-y-auto pr-1">
        {matches.slice(0, limit).map(({ name, id: asset, src }) => (
          <button key={asset} type="button" aria-label={`Use flag: ${name}`} aria-pressed={asset === current} title={name} onClick={() => onPick(asset)}
            className={`flex flex-col items-center gap-1 rounded-md border p-1 text-[10px] leading-tight hover:bg-accent ${asset === current ? "border-primary" : "border-border"}`}>
            <FlagImage sources={[src]} alt="" loading="lazy" className="h-9 w-14 object-contain" />
            <span className="line-clamp-2 w-full break-words text-center">{name}</span>
          </button>
        ))}
        {!matches.length && <p className="col-span-3 py-4 text-center text-sm text-muted-foreground">No flags match.</p>}
      </div>
      {matches.length > limit && <Button size="sm" variant="outline" onClick={() => setLimit((n) => n + PAGE * 2)}>Show more</Button>}
      <Button size="sm" variant="ghost" onClick={onCancel}>Back</Button>
      <p className="text-center text-[10px] text-muted-foreground">{OPENFRONT_CREDIT}; Wikimedia Commons (see file pages); designed flags</p>
    </div>
  );
}

import { useReducer, useState } from "react";
import { CountryFlag } from "./CountryFlag";
import { FlagPicker } from "./FlagPicker";
import { countryFlag, openFrontName, pickFlag, rerollFlag, restoreFlag } from "@/game/flags";
import { Check, Flag, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { ColorPicker } from "@/components/ui/color-picker";
import { PALETTE, hexToRgb, recolorEmpire, renameEmpire, rgbToHex } from "@/game/customize";
import type { GameState } from "@/game/state";
import { flagDataUrl, imageFlagDesign } from "@/game/flagDesign";
import { FlagCreator } from "./studio/FlagCreator";

/** Rename and recolor any living country (your own is selected first). */
export function CustomizePanel({ game, onChanged, onClose, onChangeCountry }: { game: GameState; onChanged: () => void; onClose: () => void; onChangeCountry: (id: number) => void }) {
  const alive = game.empires.filter((e) => e.alive && e.cells > 0);
  const [id, setId] = useState(alive.some((e) => e.id === 0) && !game.spectator ? 0 : alive[0]?.id ?? 0);
  const e = game.empires[id];
  const [name, setName] = useState(e?.name ?? "");
  const [note, setNote] = useState("");
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [choosingFlag, setChoosingFlag] = useState(false);
  const [designing, setDesigning] = useState(false);
  const pick = (next: number) => { setId(next); setConfirmRestart(false); setChoosingFlag(false); setName(game.empires[next]?.name ?? ""); setNote(""); };
  const color = (c: [number, number, number]) => { const err = recolorEmpire(game, id, c); setNote(err ?? "Colour updated"); if (!err) { refresh(); onChanged(); } };
  const rename = () => { const err = renameEmpire(game, id, name); setNote(err ?? "Name updated"); if (!err) { setName(game.empires[id].name); refresh(); onChanged(); } };
  if (designing && e) return <div className="absolute inset-0 z-50 overflow-y-auto bg-background"><FlagCreator title={`Design a flag for ${e.name}`} initial={{ pattern: "tricolorV", colors: [rgbToHex(e.color), "#ffffff", "#222222"], layers: [] }} onCancel={() => setDesigning(false)} onSave={(d) => { restoreFlag(e); e.flagSvg = flagDataUrl(d); setNote("Flag designed"); setDesigning(false); refresh(); onChanged(); }} /></div>;
  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-background/70 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" aria-labelledby="custom-title" className={`hud-panel flex max-h-[90dvh] max-w-[calc(100%-2rem)] flex-col gap-3 overflow-y-auto p-4 ${choosingFlag ? "w-[26rem]" : "w-80"}`}>
        <h2 id="custom-title" className="text-center text-lg font-semibold">{choosingFlag && e ? `Choose a flag for ${e.name}` : "Customise countries"}</h2>
        {choosingFlag && e ? <FlagPicker current={e.flagPick} onCancel={() => setChoosingFlag(false)}
          onUpload={(image) => { restoreFlag(e); e.flagSvg = flagDataUrl(imageFlagDesign(image)); setNote("Image flag updated"); setChoosingFlag(false); refresh(); onChanged(); }}
          onPick={(asset) => { if (pickFlag(e, asset)) { setNote(`Flag set: ${openFrontName(asset)}`); setChoosingFlag(false); refresh(); onChanged(); } }} /> : <>
        <div className="flex flex-col gap-1 text-sm">Country
          <ChoiceSelect label="Country to customise" value={id} onChange={pick}
            options={alive.map((x) => ({ value: x.id, label: x.name, hint: x.id === 0 && !game.spectator ? "(you)" : undefined, icon: <span className="size-3 shrink-0 rounded-sm border border-foreground/20" style={{ background: `rgb(${x.color.join(",")})` }} /> }))} />
        </div>
        {e && e.id === 0 && !game.spectator && <div className="flex items-center justify-between gap-3">
          <CountryFlag flag={countryFlag(game, e)} empire={e} large />
          <div className="flex flex-col gap-2">
            <Button size="sm" variant="outline" onClick={() => setChoosingFlag(true)}><Flag />Choose flag</Button>
            <Button size="sm" variant="outline" onClick={() => setDesigning(true)}><Flag />Design flag</Button>
            <Button size="sm" variant="outline" onClick={() => { rerollFlag(e); refresh(); onChanged(); }}><RotateCcw />Reroll flag</Button>
            {(e.flagSeed !== undefined || e.flagPick || e.flagSvg) && <Button size="sm" variant="ghost" onClick={() => { restoreFlag(e); refresh(); onChanged(); }}>Restore flag</Button>}
          </div>
        </div>}
        <div className="flex gap-2">
          <input aria-label="Country name" value={name} maxLength={32} onChange={(ev) => setName(ev.target.value)} onKeyDown={(ev) => ev.key === "Enter" && rename()} className="min-w-0 flex-1 rounded-md border border-border bg-background px-2 py-1 text-sm" />
          <Button size="sm" onClick={rename}>Rename</Button>
        </div>
        <div className="grid grid-cols-6 gap-1.5">
          {PALETTE.map((c) => (
            <Button variant="outline" key={c.join()} aria-label={`Colour ${rgbToHex(c)}`} aria-pressed={e?.color.every((v, i) => v === c[i]) ?? false} onClick={() => color(c)} className="h-7 p-0" style={{ background: `rgb(${c.join(",")})` }}>
              {e?.color.every((v, i) => v === c[i]) && <Check className="text-foreground" />}
            </Button>
          ))}
        </div>
        <div className="flex items-center justify-between text-sm">Custom colour
          <ColorPicker label="Custom colour" showHex value={e ? rgbToHex(e.color) : "#000000"} inUse={alive.filter((x) => x.id !== id).map((x) => rgbToHex(x.color))}
            onChange={(hex) => { const c = hexToRgb(hex); if (c) color(c); }} />
        </div>
        {note && <p role="status" className="text-center text-xs text-muted-foreground">{note}</p>}
        {id !== 0 && !game.spectator && game.phase === "play" && (confirmRestart ? <div className="flex flex-col gap-2">
          <p className="text-sm">Take control of {e?.name}? Your current country will be played by the computer. The map keeps going.</p>
          <Button onClick={() => onChangeCountry(id)}>Play as this country</Button>
          <Button variant="outline" onClick={() => setConfirmRestart(false)}>Cancel</Button>
        </div> : <Button variant="outline" onClick={() => setConfirmRestart(true)}>Play as {e?.name}</Button>)}
        <Button onClick={onClose}>Done</Button>
        </>}
      </div>
    </div>
  );
}

import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { readFlagImage, type UploadedFlagImage } from "@/game/flagImage";

export function FlagImageUpload({ onUpload, label = "Upload image" }: { onUpload: (image: UploadedFlagImage) => void; label?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return <div className="flex flex-col gap-1">
    <input ref={input} type="file" accept="image/*" aria-label={label} className="hidden" disabled={busy}
      onChange={async (event) => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (!file) return;
        setBusy(true); setError("");
        try { onUpload(await readFlagImage(file)); }
        catch (e) { setError(e instanceof Error ? e.message : "Could not open image"); }
        finally { setBusy(false); }
      }} />
    <Button size="sm" variant="outline" disabled={busy} onClick={() => input.current?.click()}><Upload />{busy ? "Opening image…" : label}</Button>
    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
  </div>;
}
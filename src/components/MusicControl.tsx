import { useEffect, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { soundtrack } from "@/game/music";

export function MusicControl({ source }: { source: string | undefined }) {
  const track = soundtrack(source);
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    setPlaying(false); setError("");
    if (audio.current) { audio.current.pause(); audio.current.volume = 0.3; }
  }, [source]);
  if (!track) return null;
  const toggle = async () => {
    const player = audio.current;
    if (!player) return;
    if (playing) { player.pause(); setPlaying(false); return; }
    try { await player.play(); setPlaying(true); setError(""); }
    catch { setError("Audio unavailable — try again"); setPlaying(false); }
  };
  return <div className="flex max-w-64 flex-col gap-1 border-t border-border pt-2">
    <audio ref={audio} src={track.url} loop preload="none" onError={() => { setError("Audio unavailable"); setPlaying(false); }} />
    <Button size="sm" variant={playing ? "default" : "outline"} aria-label={playing ? "Mute soundtrack" : "Play soundtrack"} onClick={toggle}>{playing ? <Volume2 /> : <VolumeX />}Soundtrack {playing ? "on" : "off"}</Button>
    <span className="text-xs">{track.title}</span>
    <a href={track.source} target="_blank" rel="noreferrer" className="text-[10px] text-muted-foreground underline">{track.credit}</a>
    <input type="range" min="0" max="100" defaultValue="30" aria-label="Soundtrack volume" className="hud-range w-full" onChange={(event) => { if (audio.current) audio.current.volume = Number(event.target.value) / 100; }} />
    {error && <span role="status" className="text-xs text-destructive">{error}</span>}
  </div>;
}
import { useCallback, useEffect, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { GameState } from "@/game/state";

/** Quiet synthesized battlefield sounds; audio starts only after a user click. Lives in the game so
 * the sound keeps playing while its toggle sits in the menu. */
export function useBattleSound(game: { current: GameState | null }, paused: boolean) {
  const [enabled, setEnabled] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  useEffect(() => {
    if (!enabled || paused) return;
    const timer = window.setInterval(() => {
      const s = game.current, ctx = audio.current;
      if (!ctx || ctx.state !== "running" || s?.phase !== "play" || s.combatMode !== "tokens" || !s.tokens?.divisions.some((d) => d.fighting)) return;
      const oscillator = ctx.createOscillator(), gain = ctx.createGain(), now = ctx.currentTime;
      oscillator.type = "triangle"; oscillator.frequency.setValueAtTime(90, now); oscillator.frequency.exponentialRampToValueAtTime(25, now + 0.15);
      gain.gain.setValueAtTime(0.025, now); gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
      oscillator.connect(gain); gain.connect(ctx.destination); oscillator.start(now); oscillator.stop(now + 0.23);
      oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
    }, 650);
    return () => window.clearInterval(timer);
  }, [enabled, paused, game]);
  useEffect(() => () => { void audio.current?.close(); }, []);
  const toggle = useCallback(async () => {
    if (!enabled) {
      try { audio.current ??= new AudioContext(); await audio.current.resume(); setEnabled(true); } catch { setEnabled(false); }
    } else { setEnabled(false); await audio.current?.suspend(); }
  }, [enabled]);
  return { enabled, toggle };
}

/** Menu toggle for battle sounds. */
export function BattleSoundButton({ enabled, toggle }: { enabled: boolean; toggle: () => void }) {
  return <Button variant={enabled ? "default" : "outline"} aria-pressed={enabled} onClick={toggle}>{enabled ? <Volume2 /> : <VolumeX />}Battle sounds {enabled ? "on" : "off"}</Button>;
}

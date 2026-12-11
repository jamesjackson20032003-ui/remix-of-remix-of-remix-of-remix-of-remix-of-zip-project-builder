/** Spread route searches over a full refresh cycle instead of bursting on three ticks. */
export function repathInterval(every: number, key: number): number {
  const stagger = Math.max(1, Math.floor(every));
  return every + Math.abs(Math.floor(key)) % stagger;
}

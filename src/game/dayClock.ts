/** Wall-time pacing outside simulation state. A completed day is the only unit consumed. */
export class DayClock {
  private pending = 0;
  get backlog() { return this.pending; }
  add(milliseconds: number, ticksPerSecond: number, speed: number) {
    if (!Number.isFinite(milliseconds) || milliseconds <= 0) return;
    this.pending += milliseconds / 1000 * ticksPerSecond * speed;
  }
  reset() { this.pending = 0; }
  run(maxDays: number, budgetMs: number, now: () => number, day: () => boolean): number {
    const start = now();
    let completed = 0;
    // Always finish the first due day; budgets apply between days, never mid-combat.
    while (this.pending >= 1 && completed < maxDays && (completed === 0 || now() - start < budgetMs)) {
      if (!day()) { this.reset(); break; }
      this.pending -= 1;
      completed++;
    }
    return completed;
  }
}
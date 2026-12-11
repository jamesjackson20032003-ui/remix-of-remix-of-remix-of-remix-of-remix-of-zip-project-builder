import { describe, expect, it } from "vitest";
import { PERF_PROFILES, parsePerfTier, simBudgetFor, suggestedPerfTier, workBudgetFor } from "./performance";

describe("performance tiers", () => {
  it("parses only known tiers", () => { expect(parsePerfTier("low")).toBe("low"); expect(parsePerfTier("x")).toBeNull(); });
  it("low tier caps sim time on slow frames", () => { expect(simBudgetFor(PERF_PROFILES.low, 100)).toBe(3); });
  it("high tier caps sim time on slow frames", () => { expect(simBudgetFor(PERF_PROFILES.high, 100)).toBe(4); });
  it("reserves at least 14ms of a 50 FPS frame for drawing", () => { expect(workBudgetFor(PERF_PROFILES.high, 16)).toBe(6); });
  it("redraws active high-tier overlays at 50 FPS", () => { expect(PERF_PROFILES.high.overlayMs).toBe(20); });
  it("uses cheaper unit counters on medium", () => { expect(PERF_PROFILES.medium.display.unitFlags).toBe(false); });
  it("starts constrained devices below high without overriding a saved choice", () => {
    expect(suggestedPerfTier(1, false, 2, 8)).toBe("low");
    expect(suggestedPerfTier(1, false, 4, 8)).toBe("medium");
    expect(suggestedPerfTier(1, false, 8, 4)).toBe("medium");
    expect(suggestedPerfTier(1, false, 8, 8)).toBe("high");
  });
});

import { ticksFor as tf, PERF_PROFILES as PP } from "./performance";
test("low tier never catches up more than one day on a slow frame", () => {
  expect(tf(PP.low, 50)).toBe(1);
  expect(tf(PP.high, 16)).toBe(3);
  expect(tf(PP.medium, 16)).toBe(2);
  expect(tf(PP.high, 40)).toBe(2);
  expect(PP.low.renderScale).toBe(0.5);
});

test("smooth frames get the full sim budget, slipping frames fall back to 4ms", () => {
  expect(simBudgetFor(PERF_PROFILES.high, 16)).toBe(4);
  expect(simBudgetFor(PERF_PROFILES.high, 30)).toBe(4);
});

import { SlowFrameWatch, lowerTier } from "./performance";
describe("automatic quality drop", () => {
  it("steps down one tier at a time and stops at low", () => { expect(lowerTier("high")).toBe("medium"); expect(lowerTier("medium")).toBe("low"); expect(lowerTier("low")).toBeNull(); });
  it("fires after about two seconds below 28 FPS", () => { const w = new SlowFrameWatch(); let fired = 0, n = 0; while (!fired && n < 200) { n++; if (w.push(50)) fired = n; } expect(fired).toBe(40); });
  it("ignores smooth play, single hitches and hidden tabs", () => { const w = new SlowFrameWatch(); let fired = false; for (let i = 0; i < 2000; i++) fired ||= w.push(i % 60 === 0 ? 120 : 16); for (let i = 0; i < 20; i++) fired ||= w.push(3000); expect(fired).toBe(false); });
});

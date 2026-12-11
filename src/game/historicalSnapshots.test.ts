import { describe, expect, it } from "vitest";
import { preserveScenarioBorder, resolveSnapshotName, snapshotYearFor } from "./historicalSnapshots";
describe("historical snapshots", () => {
  it("picks the nearest year at or before", () => { expect(snapshotYearFor(1939)).toBe(1938); expect(snapshotYearFor(1805)).toBe(1800); });
  it("supports ancient snapshots without substituting medieval dates", () => {
    expect(snapshotYearFor(117)).toBe(100);
    expect(snapshotYearFor(800)).toBe(800);
    expect(snapshotYearFor(1259)).toBe(1200);
    expect(snapshotYearFor(1325)).toBe(1300);
  });
  it("prevents earlier snapshots undoing the 1939 political changes", () => {
    for (const source of ["Austria", "Czechia", "Slovakia", "Albania", "Lithuania"]) expect(preserveScenarioBorder("europe1939", source)).toBe(true);
    expect(preserveScenarioBorder("europe1939", "Poland")).toBe(false);
    expect(preserveScenarioBorder("ww1Europe", "Austria")).toBe(false);
  });
  it("resolves aliases, names and sovereign suffixes", () => {
    const e = ["Japan", "Portugal", "Italy"];
    expect(resolveSnapshotName("Empire of Japan", e, { "Empire of Japan": "Japan" })).toBe(0);
    expect(resolveSnapshotName("Angola (Portugal)", e)).toBe(1);
    expect(resolveSnapshotName("Atlantis", e)).toBe(-1);
  });
});

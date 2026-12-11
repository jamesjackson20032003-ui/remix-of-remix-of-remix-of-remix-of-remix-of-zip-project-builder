import "@testing-library/jest-dom/vitest";

Object.defineProperty(window, "scrollTo", {
  writable: true,
  value: () => {},
});

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});

// Older tests make peace right after a god war; the minimum duration is tested separately.
import { CONFIG } from "../game/config";
CONFIG.godWarMinTicks = 0;

// Max Stirner's 1% appearance roll is off in tests; his own tests turn it on.
import { STIRNER } from "../game/leaders";
STIRNER.chance = 0;

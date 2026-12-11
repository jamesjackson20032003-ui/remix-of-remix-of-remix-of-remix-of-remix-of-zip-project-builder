import { describe, expect, it } from "vitest";
import { PENDING_ORDER_MS, prunePendingOrders, type PendingOrder } from "./render";
import type { GameState } from "./state";

const world = (fronts: number) => ({ offensives: Array.from({ length: fronts }, () => ({ from: 1, target: 2 })) }) as unknown as GameState;
const order: PendingOrder = { cell: 5, target: 2, sea: false, at: 1000, fronts: 0 };

describe("pending order markers", () => {
  it("stay until the host answers", () => { expect(prunePendingOrders([order], world(0), 1, 1100)).toHaveLength(1); });
  it("go once the host opens the front", () => { expect(prunePendingOrders([order], world(1), 1, 1100)).toHaveLength(0); });
  it("go after the timeout", () => { expect(prunePendingOrders([order], world(0), 1, 1000 + PENDING_ORDER_MS)).toHaveLength(0); });
});

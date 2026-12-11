import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useEventDismiss } from "./useEventDismiss";

afterEach(() => { cleanup(); vi.useRealTimers(); });

it("dismisses each displayed country event after 10 seconds, not before", () => {
  vi.useFakeTimers();
  const dismiss = vi.fn();
  const { rerender } = renderHook(({ id }: { id: number | undefined }) => useEventDismiss(id, dismiss), {
    initialProps: { id: 1 as number | undefined },
  });
  act(() => vi.advanceTimersByTime(9_999));
  expect(dismiss).not.toHaveBeenCalled();
  act(() => vi.advanceTimersByTime(1));
  expect(dismiss).toHaveBeenCalledTimes(1);
  rerender({ id: 2 });
  act(() => vi.advanceTimersByTime(5_000));
  rerender({ id: 3 });
  act(() => vi.advanceTimersByTime(9_999));
  expect(dismiss).toHaveBeenCalledTimes(1);
  act(() => vi.advanceTimersByTime(1));
  expect(dismiss).toHaveBeenCalledTimes(2);
  rerender({ id: undefined });
  act(() => vi.advanceTimersByTime(10_000));
  expect(dismiss).toHaveBeenCalledTimes(2);
});
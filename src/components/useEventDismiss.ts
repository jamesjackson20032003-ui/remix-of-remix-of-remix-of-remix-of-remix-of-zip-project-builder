import { useEffect } from "react";

/** Give each newly displayed country event its own full dismissal window. */
export function useEventDismiss(eventId: number | undefined, onDismiss: () => void) {
  useEffect(() => {
    if (eventId === undefined) return;
    const timer = window.setTimeout(onDismiss, 10_000);
    return () => window.clearTimeout(timer);
  }, [eventId, onDismiss]);
}
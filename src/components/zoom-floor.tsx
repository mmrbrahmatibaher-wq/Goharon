import { useEffect } from "react";

/** Pinch in is allowed. Pinch out stops at the normal page size. */
export function ZoomFloor() {
  useEffect(() => {
    const blockGesture = (event: Event) => {
      const scale = window.visualViewport?.scale ?? 1;
      const next = (event as Event & { scale?: number }).scale;
      if (typeof next === "number" && next < 1 && scale <= 1.02) event.preventDefault();
    };
    let start = 0;
    const onStart = (event: TouchEvent) => {
      if (event.touches.length !== 2) return;
      const [a, b] = [event.touches[0], event.touches[1]];
      start = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    };
    const onMove = (event: TouchEvent) => {
      if (event.touches.length !== 2 || !start) return;
      const [a, b] = [event.touches[0], event.touches[1]];
      const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      const scale = window.visualViewport?.scale ?? 1;
      if (dist + 10 < start && scale <= 1.02) event.preventDefault();
    };
    document.addEventListener("gesturestart", blockGesture, { passive: false });
    document.addEventListener("gesturechange", blockGesture, { passive: false });
    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: false });
    return () => {
      document.removeEventListener("gesturestart", blockGesture);
      document.removeEventListener("gesturechange", blockGesture);
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchmove", onMove);
    };
  }, []);
  return null;
}

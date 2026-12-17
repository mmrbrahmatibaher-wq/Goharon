/**
 * Server-calibrated clock (QA AUC-11 / M4). Every API payload that drives a
 * countdown carries `serverNow`; the client keeps offset = server − local and
 * all countdowns / "is the floor open" checks use local + offset. A user whose
 * device clock is off by hours still sees the correct time remaining. The
 * server is always authoritative for accepting bids regardless.
 */
import { useEffect, useState } from "react";

const g = globalThis as typeof globalThis & { __goharonClockOffset__?: number };

export function calibrate(serverNowIso: string | null | undefined, sentAt?: number): void {
  if (typeof window === "undefined" || !serverNowIso) return;
  const server = Date.parse(serverNowIso);
  if (!Number.isFinite(server)) return;
  const local = Date.now();
  const rtt = sentAt ? Math.max(0, local - sentAt) : 0;
  g.__goharonClockOffset__ = server + rtt / 2 - local;
}

export function clockOffset(): number {
  return g.__goharonClockOffset__ ?? 0;
}

export function serverTime(): number {
  return Date.now() + clockOffset();
}

/**
 * Ticking server time. The first render uses `initial` (the SSR serverNow) on
 * both server and client, so hydration is deterministic (no React #418).
 */
export function useServerNow(initial?: string | null): number {
  const [now, setNow] = useState(() => (initial ? Date.parse(initial) : 0));
  useEffect(() => {
    if (initial) calibrate(initial);
    setNow(serverTime());
    const id = window.setInterval(() => setNow(serverTime()), 1000);
    return () => window.clearInterval(id);
  }, [initial]);
  return now;
}

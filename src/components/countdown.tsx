import { useServerNow } from "@/lib/maison/server-clock";
import { countdownText } from "@/lib/maison/countdown-text";

/**
 * Countdown driven by the server-calibrated clock. Renders the static phase
 * label until mounted (now === 0) so SSR and hydration agree.
 */
export function Countdown({
  end,
  start,
  phase,
  bidCount,
  reserveMet,
  serverNow,
}: {
  end: string;
  start: string;
  phase: string;
  bidCount?: number;
  reserveMet?: boolean | null;
  serverNow?: string | null;
}) {
  const now = useServerNow(serverNow);
  return <span className="tabular-nums">{countdownText({ end, start, phase, bidCount, reserveMet }, now)}</span>;
}

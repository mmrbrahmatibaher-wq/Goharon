import { phaseLabel } from "@/lib/maison/catalog";

export function countdownText(
  lot: { end: string; start: string; phase: string; bidCount?: number; reserveMet?: boolean | null },
  now: number,
): string {
  if (lot.phase === "sold") return "Sold";
  if (lot.phase === "unsold") return unsoldReason(lot.bidCount ?? 0, lot.reserveMet ?? null);
  if (lot.phase === "draft") return "Draft";
  if (lot.phase === "ended") return "Closed — confirming result";
  if (!now) return phaseLabel(lot.phase);
  const startMs = Date.parse(lot.start);
  const upcoming = lot.phase === "upcoming" && startMs > now;
  const ms = Date.parse(upcoming ? lot.start : lot.end) - now;
  if (ms <= 0) return upcoming ? "Opening" : "Closed";
  return formatRemain(ms, upcoming);
}

/** Same reasons as the lot page's closed copy (QA FE-05). */
export function unsoldReason(bidCount: number, reserveMet: boolean | null): string {
  if (bidCount === 0) return "Closed — no bids";
  if (reserveMet === false) return "Closed — reserve not met";
  return "Closed — released (payment not completed)";
}

export function stillOnFloor(lot: { startsAt: string; endsAt: string; phase: string }, now: number) {
  if (lot.phase !== "live" && lot.phase !== "upcoming") return false;
  if (!now) return true;
  return new Date(lot.endsAt).getTime() > now;
}

function formatRemain(ms: number, upcoming: boolean) {
  const total = Math.floor(ms / 1000);
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const parts: string[] = [];
  if (days) parts.push(`${days}d`);
  parts.push(`${hours}h`, `${minutes}m`, `${seconds}s`);
  const clock = parts.join(" ");
  return upcoming ? `Opens in ${clock}` : `Closes in ${clock}`;
}

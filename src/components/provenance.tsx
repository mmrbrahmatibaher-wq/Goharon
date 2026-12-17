import { IMAGE_NOTE } from "@/lib/maison/provenance";
import type { ImageKind } from "@/lib/maison/types";

export function ImageBadge({ kind, compact = false }: { kind: ImageKind; compact?: boolean }) {
  const note = IMAGE_NOTE[kind];
  if (!note) return null;
  const short: Record<ImageKind, string> = {
    owner_photo: "",
    ai_illustration: "Illustrative image",
    unknown_source: "Source unverified",
    reference: "Reference image",
    missing: "Photo to come",
  };
  return (
    <span
      className="pointer-events-none absolute left-2 top-2 bg-white/90 px-2 py-1 text-[11px] font-medium uppercase tracking-wide text-ink"
      title={note}
    >
      {compact ? short[kind] : note}
    </span>
  );
}

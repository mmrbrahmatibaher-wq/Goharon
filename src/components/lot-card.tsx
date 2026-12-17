import { Link } from "@tanstack/react-router";
import { Countdown } from "@/components/countdown";
import { ImageBadge } from "@/components/provenance";
import { BRANDS, categoryById } from "@/lib/maison/catalog";
import { labelOf, usd } from "@/lib/maison/format";
import type { LotCard } from "@/lib/maison/types";

export function LotCardView({ lot }: { lot: LotCard }) {
  const hammer = lot.currentBid ?? lot.startingPrice;
  const category = categoryById(lot.category);
  return (
    <Link to="/lots/$slug" params={{ slug: lot.slug }} className="group block min-w-0 text-center">
      <span className="relative block aspect-square w-full overflow-hidden bg-[#f3f2ec]">
        <img
          src={lot.image}
          alt={lot.title}
          loading="lazy"
          decoding="async"
          draggable={false}
          className="absolute inset-0 h-full w-full object-contain object-center p-3 transition-transform duration-700 ease-out group-hover:scale-[1.015] sm:p-5"
        />
        <ImageBadge kind={lot.imageKind} compact />
      </span>
      <span className="mt-4 block px-1 text-[10px] uppercase tracking-[0.28em] text-muted sm:mt-5 sm:px-2 sm:tracking-[0.32em]">{category?.en ?? lot.category}</span>
      <span className="mt-3 block px-1 text-[11px] uppercase tracking-[0.16em] text-ink sm:mt-5 sm:px-2 sm:tracking-[0.22em]">{lot.title}</span>
      {lot.brand && lot.brand !== "independent" ? (
        <span className="mt-3 block text-[10px] uppercase tracking-[0.28em] text-muted">{labelOf(BRANDS, lot.brand)}</span>
      ) : null}
      <span className="mt-2 block text-[13px] tracking-wide text-ink-soft">{usd(hammer)}</span>
      <span className="mt-1 block text-[10px] uppercase tracking-[0.22em] text-gold-ink">
        <Countdown end={lot.endsAt} start={lot.startsAt} phase={lot.phase} bidCount={lot.bidCount} />
      </span>
    </Link>
  );
}

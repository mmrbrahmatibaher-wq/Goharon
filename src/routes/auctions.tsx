import { createFileRoute } from "@tanstack/react-router";
import { LotCardView } from "@/components/lot-card";
import { stillOnFloor } from "@/lib/maison/countdown-text";
import { useServerNow as useNow } from "@/lib/maison/server-clock";
import { Shell } from "@/components/shell";
import { controlClass } from "@/components/ui";
import { listLots } from "@/lib/maison/api";
import { BRANDS, GEMS, METALS } from "@/lib/maison/catalog";
import { auctionSearch, parseAuctionSearch, type AuctionSearch } from "@/lib/maison/search";
import { useFreshData } from "@/lib/use-live";

export const Route = createFileRoute("/auctions")({
  validateSearch: (search: Record<string, unknown>): AuctionSearch => parseAuctionSearch(search),
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => listLots({ data: { ...deps, limit: 48 } }),
  component: AuctionsPage,
});

const TITLES: Record<AuctionSearch["phase"], string> = {
  live: "Live Auctions",
  upcoming: "Upcoming Auctions",
  past: "Past Auctions",
};

function AuctionsPage() {
  const search = Route.useSearch();
  const loaded = useFreshData(Route.useLoaderData(), () => listLots({ data: { ...search, limit: 48 } }));
  const now = useNow();
  const lots = loaded.filter((lot) => stillOnFloor(lot, now));
  const navigate = Route.useNavigate();
  const title = TITLES[search.phase];

  function apply(partial: Partial<AuctionSearch>) {
    void navigate({ search: auctionSearch({ ...search, ...partial }) });
  }

  return (
    <Shell>
      <div className="mx-auto max-w-6xl px-4 py-12">
        <p className="font-display tracking-widest text-gold-ink">Auctions</p>
        <h1 className="mt-2 text-4xl font-medium">{title}</h1>
        <div className="mt-8 grid gap-3 md:grid-cols-4">
          <select aria-label="Metal" className={controlClass} value={search.metal} onChange={(e) => apply({ metal: e.target.value })}>
            <option value="">All metals</option>
            {METALS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
          <select aria-label="Stone" className={controlClass} value={search.gem} onChange={(e) => apply({ gem: e.target.value })}>
            <option value="">All stones</option>
            {GEMS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
          <select aria-label="Maker" className={controlClass} value={search.brand} onChange={(e) => apply({ brand: e.target.value })}>
            <option value="">All brands</option>
            {BRANDS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
          <input
            className={controlClass}
            value={search.q}
            aria-label="Search lots"
            placeholder="Search"
            onChange={(e) => apply({ q: e.target.value })}
          />
        </div>
        <div className="mt-10 grid grid-cols-2 gap-x-3 gap-y-10 sm:gap-x-6 md:grid-cols-3 lg:gap-x-8 lg:gap-y-16 xl:grid-cols-4">
          {lots.map((lot) => (
            <LotCardView key={lot.id} lot={lot} />
          ))}
        </div>
        {search.phase === "past" ? (
          // QA FE-10: say why this list is empty instead of showing a silent blank.
          <p className="mt-8 text-sm text-muted" role="status">
            Ended auctions are not listed publicly. If you took part, every bid, win and payment window stays in your account.
          </p>
        ) : lots.length === 0 ? (
          <p className="mt-8 text-sm text-muted">No lots match these filters.</p>
        ) : null}
      </div>
    </Shell>
  );
}

import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { JewelryFilters, type CatalogSort } from "@/components/filters";
import { LotCardView } from "@/components/lot-card";
import { Shell } from "@/components/shell";
import { listLots } from "@/lib/maison/api";
import { parseJewelrySearch, jewelrySearch, type JewelrySearch } from "@/lib/maison/search";
import { useFreshData } from "@/lib/use-live";

export const Route = createFileRoute("/jewelry/")({
  validateSearch: (search: Record<string, unknown>): JewelrySearch => parseJewelrySearch(search),
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => listLots({ data: deps }),
  component: JewelryIndex,
});

function JewelryIndex() {
  const search = Route.useSearch();
  const lots = useFreshData(Route.useLoaderData(), () => listLots({ data: search }));
  const title = search.tier === "high" ? "High jewelry" : "All collections";
  const shown = lots.filter((lot) => Boolean(search.q.trim()) || lot.category !== "watches");
  const [sort, setSort] = useState<CatalogSort>("rec");
  const ordered = useMemo(() => {
    if (sort === "rec") return shown;
    const price = (lot: (typeof shown)[number]) => lot.currentBid ?? lot.startingPrice;
    return [...shown].sort((a, b) => (sort === "asc" ? price(a) - price(b) : price(b) - price(a)));
  }, [shown, sort]);
  return (
    <Shell>
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-10 lg:grid-cols-[15rem_1fr]">
        <div>
          <p className="text-[11px] uppercase tracking-[0.14em] text-neutral-500">
            <Link to="/" className="hover:underline">Home</Link>
            {" / Jewelry / "}
            {title}
          </p>
          <div className="mt-8">
            <JewelryFilters search={search} path="/jewelry" sort={sort} onSort={setSort} />
          </div>
        </div>
        <div>
          <p className="text-right text-[12px] tracking-wide">{ordered.length} Models</p>
          <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-12 md:grid-cols-3">
            {ordered.map((lot) => (
              <LotCardView key={lot.id} lot={lot} />
            ))}
          </div>
          {ordered.length === 0 ? <p className="mt-8 text-sm text-muted">No published lots match these filters.</p> : null}
        </div>
      </div>
    </Shell>
  );
}


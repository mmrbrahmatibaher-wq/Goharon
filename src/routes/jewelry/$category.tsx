import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { stillOnFloor } from "@/lib/maison/countdown-text";
import { useServerNow as useNow } from "@/lib/maison/server-clock";
import { JewelryFilters, type CatalogSort } from "@/components/filters";
import { LotCardView } from "@/components/lot-card";
import { Shell } from "@/components/shell";
import { listLots, noteVisit } from "@/lib/maison/api";
import { visitorKey } from "@/lib/maison/visitor";
import { categoryById } from "@/lib/maison/catalog";
import { jewelrySearch, parseJewelrySearch, type JewelrySearch } from "@/lib/maison/search";
import { useFreshData } from "@/lib/use-live";

export const Route = createFileRoute("/jewelry/$category")({
  validateSearch: (search: Record<string, unknown>): JewelrySearch => parseJewelrySearch(search),
  loaderDeps: ({ search }) => search,
  loader: ({ params, deps }) => listLots({ data: { ...deps, category: params.category } }),
  component: CategoryPage,
});

function CategoryPage() {
  const { category: id } = Route.useParams();
  const search = Route.useSearch();
  const loaded = useFreshData(Route.useLoaderData(), () => listLots({ data: { ...search, category: id } }));
  const now = useNow();
  const lots = loaded.filter((lot) => stillOnFloor(lot, now));
  const category = categoryById(id);
  const [sort, setSort] = useState<CatalogSort>("rec");
  const ordered = useMemo(() => sortLots(lots, sort), [lots, sort]);
  useEffect(() => {
    void noteVisit({ data: { category: id, visitor: visitorKey() } }).catch(() => undefined);
  }, [id]);
  if (!category) {
    return (
      <Shell>
        <div className="mx-auto max-w-3xl px-4 py-20">
          <h1 className="text-3xl">This department is not in the catalogue</h1>
          <Link to="/jewelry" search={jewelrySearch()} className="mt-4 inline-flex text-sm text-wine">
            Back to jewelry
          </Link>
        </div>
      </Shell>
    );
  }
  return (
    <Shell>
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-10 lg:grid-cols-[15rem_1fr]">
        <div>
          <p className="text-[11px] uppercase tracking-[0.14em] text-neutral-500">
            <Link to="/" className="hover:underline">Home</Link>
            {" / "}
            <Link to="/jewelry" search={jewelrySearch()} className="hover:underline">Jewelry</Link>
            {" / "}
            {category.en}
          </p>
          <div className="mt-8">
            <JewelryFilters search={search} path="/jewelry/$category" category={category.id} sort={sort} onSort={setSort} />
          </div>
        </div>
        <div>
          <p className="text-right text-[12px] tracking-wide">{ordered.length} Models</p>
          <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-12 sm:grid-cols-2 md:grid-cols-3">
            {ordered.map((lot) => (
              <LotCardView key={lot.id} lot={lot} />
            ))}
            {ordered.length === 0 ? <p className="text-sm text-muted">No lots in this department match the current filters.</p> : null}
          </div>
        </div>
      </div>
    </Shell>
  );
}

function sortLots<T extends { currentBid: number | null; startingPrice: number }>(lots: T[], sort: CatalogSort): T[] {
  if (sort === "rec") return lots;
  const price = (lot: T) => lot.currentBid ?? lot.startingPrice;
  return [...lots].sort((a, b) => (sort === "asc" ? price(a) - price(b) : price(b) - price(a)));
}

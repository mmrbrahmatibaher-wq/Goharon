import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { AdminNav } from "@/components/admin-nav";
import { Shell } from "@/components/shell";
import { Button, controlClass } from "@/components/ui";
import { listAdminLots } from "@/lib/maison/api";
import { phaseLabel } from "@/lib/maison/catalog";
import { usd } from "@/lib/maison/format";
import type { AdminLot } from "@/lib/maison/types";
import { useHouseProfile } from "@/lib/maison/use-profile";
import { useLiveReload } from "@/lib/use-live";

export const Route = createFileRoute("/admin/catalog")({
  component: CatalogPage,
});

function CatalogPage() {
  const { user, profile, isPending } = useHouseProfile();
  const [lots, setLots] = useState<AdminLot[]>([]);
  const [q, setQ] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(() => {
    return listAdminLots({ data: "all" })
      .then(setLots)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "The catalogue could not be read"));
  }, []);

  useEffect(() => {
    if (profile?.role === "admin") void load();
  }, [profile?.role, load]);
  useLiveReload(profile?.role === "admin", () => void load());

  if (isPending) return <Shell><p className="px-4 py-20 text-center">Checking access…</p></Shell>;
  if (!user) return <RedirectToSignIn />;
  if (profile && profile.role !== "admin") {
    return <Shell><p className="px-4 py-20 text-center">Only an administrator can edit pieces.</p></Shell>;
  }

  const needle = q.trim().toLowerCase();
  const shown = needle
    ? lots.filter((lot) => `${lot.title} ${lot.titleEn ?? ""} ${lot.lotNo}`.toLowerCase().includes(needle))
    : lots;

  return (
    <Shell>
      <div className="mx-auto max-w-4xl px-4 py-12">
        <p className="font-display tracking-widest text-gold-ink" dir="ltr">House desk</p>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
          <h1 className="text-4xl font-medium">Products</h1>
          <Link to="/admin/new">
            <Button>New piece</Button>
          </Link>
        </div>
        <AdminNav />
        <label className="mt-8 block text-sm">
          <span className="text-muted">Search the pieces</span>
          <input
            className={`${controlClass} mt-2`}
            value={q}
            onChange={(event) => setQ(event.target.value)}
            placeholder="Name or lot number"
          />
        </label>
        {error ? <p className="mt-4 text-sm text-wine">{error}</p> : null}
        <ul className="mt-6 divide-y divide-line border-y border-line text-sm">
          {shown.map((lot) => (
            <li key={lot.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <p>{lot.title}</p>
                <p className="text-xs text-muted" dir="ltr">
                  {lot.lotNo} · {phaseLabel(lot.phase)}
                  {lot.billboardSlot ? ` · billboard ${lot.billboardSlot}` : ""}
                </p>
              </div>
              <span className="tabular-nums">{usd(lot.currentBid ?? lot.startingPrice)}</span>
              <Link to="/admin/lots/$id" params={{ id: lot.id }} className="inline-flex min-h-11 items-center underline">
                Edit
              </Link>
            </li>
          ))}
          {shown.length === 0 ? <li className="py-3 text-muted">No piece matches that search.</li> : null}
        </ul>
      </div>
    </Shell>
  );
}

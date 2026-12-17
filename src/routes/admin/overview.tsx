import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { AdminNav } from "@/components/admin-nav";
import { Shell } from "@/components/shell";
import { houseArchive } from "@/lib/maison/api";
import { useHouseProfile } from "@/lib/maison/use-profile";
import { useLiveReload } from "@/lib/use-live";

type Archive = Awaited<ReturnType<typeof houseArchive>>;

export const Route = createFileRoute("/admin/overview")({
  component: OverviewPage,
});

function OverviewPage() {
  const { user, profile, isPending } = useHouseProfile();
  const [data, setData] = useState<Archive | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (profile?.role !== "admin") return;
    void houseArchive()
      .then(setData)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "The archive could not be read"));
  }, [profile?.role]);
  useLiveReload(profile?.role === "admin", () => {
    void houseArchive()
      .then(setData)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "The archive could not be read"));
  });

  if (isPending) return <Shell><p className="px-4 py-20 text-center">Checking access…</p></Shell>;
  if (!user) return <RedirectToSignIn />;
  if (profile && profile.role !== "admin") return <Shell><p className="px-4 py-20 text-center">Only the house desk can see this.</p></Shell>;

  const months = [...new Set(data?.visits.map((row) => row.month) ?? [])];

  return (
    <Shell>
      <div className="mx-auto max-w-5xl px-4 py-12">
        <Link to="/admin" className="text-sm text-muted">Back to the desk</Link>
        <h1 className="mt-3 text-4xl font-medium">Overview</h1>
        <AdminNav />
        {error ? <p className="mt-4 text-sm text-wine">{error}</p> : null}
        <section className="mt-10">
          <h2 className="text-xl font-medium">Pieces on the site</h2>
          <Bars rows={(data?.stock ?? []).map((row) => ({ label: row.category, value: row.listed }))} />
        </section>
        <section className="mt-12">
          <h2 className="text-xl font-medium">Visitors, kept by month</h2>
          <Bars
            rows={(data?.visits ?? []).slice(0, 12).map((row) => ({ label: `${row.month} · ${row.category}`, value: row.visitors }))}
          />
          {months.map((month) => (
            <div key={month} className="mt-6">
              <h3 className="text-sm uppercase tracking-[0.14em]">{month}</h3>
              <ul className="mt-2 text-sm">
                {(data?.visits ?? []).filter((row) => row.month === month).map((row) => (
                  <li key={`${month}-${row.category}`} className="flex justify-between border-b border-line py-2">
                    <span className="capitalize">{row.category}</span>
                    <span>{row.visitors}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {months.length === 0 ? <p className="mt-3 text-sm text-muted">No visits recorded yet.</p> : null}
        </section>
        <section className="mt-12">
          <h2 className="text-xl font-medium">Who took part, by month</h2>
          <Bars rows={(data?.bids ?? []).slice(0, 12).map((row) => ({ label: `${row.month} · ${row.category}`, value: row.bids }))} />
          <ul className="mt-4 text-sm">
            {(data?.bids ?? []).map((row) => (
              <li key={`${row.month}-${row.category}`} className="flex justify-between border-b border-line py-2">
                <span>{row.month} · <span className="capitalize">{row.category}</span></span>
                <span>{row.bidders} people · {row.bids} bids</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </Shell>
  );
}

function Bars({ rows }: { rows: { label: string; value: number }[] }) {
  const peak = Math.max(1, ...rows.map((row) => row.value));
  if (rows.length === 0) return <p className="mt-3 text-sm text-muted">Nothing recorded yet.</p>;
  return (
    <ul className="mt-4 grid gap-2">
      {rows.map((row) => (
        <li key={row.label} className="grid grid-cols-[9rem_1fr_3rem] items-center gap-3 text-sm">
          <span className="truncate capitalize">{row.label}</span>
          <span className="h-2 bg-[#f3f2ec]">
            <span className="block h-2 bg-ink" style={{ width: `${Math.max(4, (row.value / peak) * 100)}%` }} />
          </span>
          <span className="text-right tabular-nums">{row.value}</span>
        </li>
      ))}
    </ul>
  );
}

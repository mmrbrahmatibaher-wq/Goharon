import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { AdminNav } from "@/components/admin-nav";
import { Shell } from "@/components/shell";
import { houseBooks, setHouseBudget } from "@/lib/maison/api";
import { formatWhen, usd } from "@/lib/maison/format";
import { useHouseProfile } from "@/lib/maison/use-profile";
import { useLiveReload } from "@/lib/use-live";

type Books = Awaited<ReturnType<typeof houseBooks>>;

export const Route = createFileRoute("/admin/revenue")({
  component: RevenuePage,
});

function RevenuePage() {
  const { user, profile, isPending } = useHouseProfile();
  const [data, setData] = useState<Books | null>(null);
  const [error, setError] = useState("");
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [budget, setBudget] = useState("");
  const [note, setNote] = useState("");

  function load() {
    return houseBooks()
      .then(setData)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "The books could not be read"));
  }

  useEffect(() => {
    if (profile?.role !== "admin") return;
    void load();
  }, [profile?.role]);
  useLiveReload(profile?.role === "admin", () => void load());

  if (isPending) return <Shell><p className="px-4 py-20 text-center">Checking access…</p></Shell>;
  if (!user) return <RedirectToSignIn />;
  if (profile && profile.role !== "admin") return <Shell><p className="px-4 py-20 text-center">Only the house desk can see this.</p></Shell>;

  const year = month.slice(0, 4);
  const monthSales = (data?.sales ?? []).filter((sale) => sale.at.slice(0, 7) === month);
  const yearSales = (data?.sales ?? []).filter((sale) => sale.at.slice(0, 4) === year);
  const monthBook = data?.months.find((row) => row.month === month);
  const yearBook = data?.years.find((row) => row.year === year);
  const planned = data?.budgets.find((row) => row.month === month);

  return (
    <Shell>
      <div className="mx-auto max-w-5xl px-4 py-12">
        <Link to="/admin" className="text-sm text-muted">Back to the desk</Link>
        <h1 className="mt-3 text-4xl font-medium">Revenue</h1>
        <AdminNav />
        <p className="mt-3 text-sm text-muted">
          Sale price is the hammer. House income is the buyer’s premium. Forfeited sales are left out. Months and years stay here to be opened again.
        </p>
        {error ? <p className="mt-4 text-sm text-wine">{error}</p> : null}
        <dl className="mt-8 grid gap-3 sm:grid-cols-3">
          <Stat k="Sold to date" v={usd(data?.hammer ?? 0)} />
          <Stat k="House income to date" v={usd(data?.premium ?? 0)} />
          <Stat k="Sales" v={String(data?.sales.length ?? 0)} />
        </dl>
        <form
          className="mt-10 grid gap-3 border border-line p-4 sm:grid-cols-[10rem_10rem_1fr_auto]"
          onSubmit={(event) => {
            event.preventDefault();
            void setHouseBudget({ data: { month, dollars: budget, note } }).then((result) => {
              if (!result.ok) setError(result.error);
              else void load();
            });
          }}
        >
          <label className="text-sm">
            Month
            <input className="mt-1 w-full border border-line px-2 py-2" type="month" value={month} onChange={(event) => setMonth(event.target.value)} />
          </label>
          <label className="text-sm">
            Budget (USD)
            <input className="mt-1 w-full border border-line px-2 py-2" inputMode="decimal" value={budget} onChange={(event) => setBudget(event.target.value)} />
          </label>
          <label className="text-sm">
            Note
            <input className="mt-1 w-full border border-line px-2 py-2" value={note} onChange={(event) => setNote(event.target.value)} />
          </label>
          <button type="submit" className="self-end bg-black px-4 py-2 text-[11px] uppercase tracking-[0.14em] text-white">Save budget</button>
        </form>
        <p className="mt-4 text-sm">
          {month}: sold {usd(monthBook?.hammer ?? 0)} · house {usd(monthBook?.premium ?? 0)}
          {planned ? ` · budget ${usd(planned.cents)}` : ""}
          {planned?.note ? ` · ${planned.note}` : ""}
        </p>
        <p className="mt-1 text-sm text-muted">
          {year}: sold {usd(yearBook?.hammer ?? 0)} · house {usd(yearBook?.premium ?? 0)} · {yearSales.length} sale(s)
        </p>
        <h2 className="mt-10 text-xl font-medium">Sold in {month}</h2>
        <ul className="mt-3 text-sm">
          {monthSales.map((sale) => (
            <li key={`${sale.lotNo}-${sale.at}`} className="grid gap-1 border-b border-line py-3 sm:grid-cols-[1fr_auto]">
              <span>{sale.title} · {sale.lotNo}</span>
              <span className="tabular-nums">{usd(sale.hammer)} · house {usd(sale.premium)} · {formatWhen(sale.at)}</span>
            </li>
          ))}
          {monthSales.length === 0 ? <li className="text-muted">Nothing sold in this month.</li> : null}
        </ul>
        <h2 className="mt-12 text-xl font-medium">Every month</h2>
        <ul className="mt-3 text-sm">
          {(data?.months ?? []).map((row) => (
            <li key={row.month}>
              <button type="button" className="flex w-full justify-between border-b border-line py-2 text-left" onClick={() => setMonth(row.month)}>
                <span>{row.month}</span>
                <span>{usd(row.hammer)} · house {usd(row.premium)} · {row.count}</span>
              </button>
            </li>
          ))}
        </ul>
        <h2 className="mt-12 text-xl font-medium">Every year</h2>
        <ul className="mt-3 text-sm">
          {(data?.years ?? []).map((row) => (
            <li key={row.year} className="flex justify-between border-b border-line py-2">
              <span>{row.year}</span>
              <span>{usd(row.hammer)} · house {usd(row.premium)} · {row.count}</span>
            </li>
          ))}
        </ul>
      </div>
    </Shell>
  );
}

function Stat({ k, v }: { k: string; v: string }) {
  return (
    <div className="border border-line p-4">
      <dt className="text-xs text-muted">{k}</dt>
      <dd className="mt-2 font-display text-3xl">{v}</dd>
    </div>
  );
}

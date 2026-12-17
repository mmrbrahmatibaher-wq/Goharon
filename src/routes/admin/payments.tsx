import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AdminNav } from "@/components/admin-nav";
import { Shell } from "@/components/shell";
import { HouseAuthForm } from "@/components/house-auth";
import { Button, controlClass } from "@/components/ui";
import { listSandboxPayments, refundSandboxPayment } from "@/lib/maison/api";
import { formatWhen } from "@/lib/maison/format";
import type { SandboxPaymentAdmin, SandboxStatus } from "@/lib/maison/payments/view";
import { useHouseProfile } from "@/lib/maison/use-profile";
import { useLiveReload } from "@/lib/use-live";

export const Route = createFileRoute("/admin/payments")({
  component: PaymentsPage,
});

const FILTERS: Array<{ value: "all" | SandboxStatus; label: string }> = [
  { value: "all", label: "All" },
  { value: "success", label: "Confirmed" },
  { value: "pending", label: "Waiting" },
  { value: "failed", label: "Declined" },
  { value: "cancelled", label: "Cancelled" },
  { value: "refunded", label: "Refunded" },
];

function PaymentsPage() {
  const { user, profile, isPending } = useHouseProfile();
  const [rows, setRows] = useState<SandboxPaymentAdmin[]>([]);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["value"]>("all");
  const [busy, setBusy] = useState("");
  const isAdmin = profile?.role === "admin";

  function load() {
    return listSandboxPayments()
      .then(setRows)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "The list could not be read"));
  }

  useEffect(() => {
    if (!isAdmin) return;
    void load();
  }, [isAdmin]);
  useLiveReload(isAdmin, () => void load());

  if (isPending) {
    return (
      <Shell>
        <p className="px-4 py-20 text-center text-sm">Checking access…</p>
      </Shell>
    );
  }
  if (!user || (profile && profile.role !== "admin")) {
    return (
      <Shell>
        <div className="mx-auto grid max-w-xl gap-6 px-4 py-16">
          <div>
            <p className="font-display tracking-widest text-gold-ink">House desk</p>
            <h1 className="mt-2 text-4xl font-medium">Test payments</h1>
          </div>
          <HouseAuthForm redirectTo="/admin/payments" />
        </div>
      </Shell>
    );
  }

  const shown = filter === "all" ? rows : rows.filter((row) => row.status === filter);

  function refund(row: SandboxPaymentAdmin) {
    const reason = window.prompt("Reason for the test refund (at least 5 characters, kept in the audit log):");
    if (!reason || reason.trim().length < 5) {
      if (reason != null) setError("Give a reason of at least 5 characters. It is kept in the audit log.");
      return;
    }
    setBusy(row.id);
    void refundSandboxPayment({ data: { paymentId: row.id, reason: reason.trim() } }).then((result) => {
      setBusy("");
      if (!result.ok) {
        setError(result.error);
        return;
      }
      void load();
    });
  }

  return (
    <Shell>
      <div className="mx-auto max-w-6xl px-4 py-12">
        <p className="font-display tracking-widest text-gold-ink">House desk</p>
        <h1 className="mt-2 text-4xl font-medium">Test payments</h1>
        <p className="mt-3 max-w-2xl text-sm leading-7 text-muted">
          Sandbox only. No card number is stored, and no provider was contacted. A confirmed row is what marked the sale paid.
        </p>
        <AdminNav />
        {error ? <p className="mt-4 text-sm text-wine">{error}</p> : null}
        <label className="mt-6 flex max-w-xs flex-col gap-2 text-sm">
          <span className="font-medium">Status</span>
          <select className={controlClass} value={filter} onChange={(event) => setFilter(event.target.value as (typeof FILTERS)[number]["value"])}>
            {FILTERS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <div className="mt-6 overflow-x-auto border border-line">
          <table className="w-full min-w-[44rem] text-left text-sm">
            <thead className="border-b border-line text-xs uppercase tracking-widest text-muted">
              <tr>
                <th className="px-3 py-3 font-medium">When</th>
                <th className="px-3 py-3 font-medium">Buyer</th>
                <th className="px-3 py-3 font-medium">Sale</th>
                <th className="px-3 py-3 font-medium">Method</th>
                <th className="px-3 py-3 font-medium">Billing</th>
                <th className="px-3 py-3 font-medium">Amount</th>
                <th className="px-3 py-3 font-medium">Status</th>
                <th className="px-3 py-3 font-medium"> </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => (
                <tr key={row.id} className="border-b border-line align-top">
                  <td className="px-3 py-3 text-xs text-muted">{formatWhen(row.createdAt)}</td>
                  <td className="px-3 py-3">{row.email}</td>
                  <td className="px-3 py-3">
                    <span className="block">{row.title}</span>
                    <span className="text-xs text-muted">{row.lotNo}</span>
                  </td>
                  <td className="px-3 py-3">
                    <span className="block">{row.methodLabel}</span>
                    <span className="text-xs text-muted">{row.instrumentLabel ?? row.payerLabel ?? ""}</span>
                  </td>
                  <td className="px-3 py-3">
                    {row.billingCountryName}
                    <span className="block text-xs text-muted">{row.displayLabel}</span>
                  </td>
                  <td className="px-3 py-3 tabular-nums">{row.invoiceLabel}</td>
                  <td className="px-3 py-3">
                    {row.statusLabel}
                    {row.failureReason ? <span className="mt-1 block text-xs text-wine">{row.failureReason}</span> : null}
                  </td>
                  <td className="px-3 py-3">
                    {row.status === "success" ? (
                      <Button type="button" tone="ghost" disabled={busy === row.id} onClick={() => refund(row)}>
                        Refund
                      </Button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {shown.length === 0 ? <p className="mt-4 text-sm text-muted">No test payments yet.</p> : null}
      </div>
    </Shell>
  );
}

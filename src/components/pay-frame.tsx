import type { ReactNode } from "react";
import { formatWhen } from "@/lib/maison/format";
import type { CheckoutDesk } from "@/lib/maison/payments/view";
import type { Payable } from "@/lib/maison/types";

export function TestBanner() {
  return (
    <p className="border border-gold bg-ivory px-4 py-3 text-xs uppercase tracking-widest text-gold-ink">
      Test mode — no real money
    </p>
  );
}

export function PaySummary({
  sale,
  desk,
}: {
  sale: Payable;
  desk: CheckoutDesk;
}) {
  return (
    <aside className="order-first border border-line bg-paper p-6 lg:order-2">
      <div className="flex gap-4">
        {sale.image ? (
          <img src={sale.image} alt="" className="h-20 w-16 shrink-0 bg-[#f3efe7] object-contain object-center sm:h-24 sm:w-20 lg:h-28 lg:w-24" />
        ) : null}
        <div>
          <p className="text-xs text-muted">{sale.lotNo}</p>
          <h2 className="mt-1 font-display text-2xl font-medium">{sale.title}</h2>
        </div>
      </div>
      <dl className="mt-6 grid gap-3 text-sm">
        <div className="flex justify-between gap-4">
          <dt className="text-muted">Amount of record</dt>
          <dd className="tabular-nums">{desk.quote.invoiceLabel}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-muted">Shown in {desk.quote.currency}</dt>
          <dd className="tabular-nums">{desk.quote.displayLabel}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-muted">Delivery</dt>
          <dd>
            {desk.delivery?.method === "in_person"
              ? "In-person collection"
              : desk.delivery?.countryName ?? "Not entered"}
          </dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-muted">House account</dt>
          <dd>London</dd>
        </div>
      </dl>
      <p className="mt-4 text-xs leading-5 text-muted">You choose Mastercard, Visa, Apple Pay, American Express, PayPal, iDEAL, or Google Pay.</p>
      {!sale.paidAt && !sale.forfeited ? (
        <p className="mt-4 text-xs leading-5 text-muted">Settle by {formatWhen(sale.payDueAt)}. After that the piece is taken back.</p>
      ) : null}
    </aside>
  );
}

export function PayShell({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-12">
      <TestBanner />
      {children}
    </div>
  );
}

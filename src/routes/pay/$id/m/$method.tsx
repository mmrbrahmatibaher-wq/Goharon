import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { BrandGate } from "@/components/brand-gate";
import { cancelSandboxPayment, openCheckout, refreshSandboxPayment, submitSandboxPayment } from "@/lib/maison/api";
import { payChoice } from "@/lib/maison/payments/choices";
import type { CheckoutDesk, SandboxPaymentView } from "@/lib/maison/payments/view";
import { useHouseProfile } from "@/lib/maison/use-profile";

export const Route = createFileRoute("/pay/$id/m/$method")({
  component: MethodPage,
});

function MethodPage() {
  const { id, method } = Route.useParams();
  const { user, isPending } = useHouseProfile();
  const [desk, setDesk] = useState<CheckoutDesk | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [latest, setLatest] = useState<SandboxPaymentView | null>(null);
  const choice = payChoice(method);

  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    let cancel = false;
    void (async () => {
      const next = await openCheckout({ data: id });
      if (cancel) return;
      if (!next) {
        setMissing(true);
        return;
      }
      setDesk(next);
    })().catch((err: unknown) => {
      if (!cancel) setError(err instanceof Error ? err.message : "This payment could not be opened");
    });
    return () => {
      cancel = true;
    };
  }, [id, userId]);

  if (isPending || (user && !desk && !missing && !error)) {
    return <p className="px-4 py-20 text-center text-sm text-[#687173]">Opening this method…</p>;
  }
  if (!user) return <Navigate to="/login" search={{ redirect: `/pay/${id}/m/${method}`, mode: "in" }} />;
  if (missing || !desk) {
    return <p className="px-4 py-20 text-center text-sm">This payment is not on your account.</p>;
  }
  if (!desk.delivery) {
    return (
      <p className="px-4 py-20 text-center text-sm">
        The delivery address comes first.{" "}
        <Link to="/pay/$id" params={{ id }} className="underline">
          Enter the address
        </Link>
        .
      </p>
    );
  }
  if (!choice) {
    return <Navigate to="/pay/$id" params={{ id }} replace />;
  }

  const sale = desk.sale;
  const pendingPayment = desk.payments.find((item) => item.status === "pending") ?? null;
  const shown = latest ?? (sale.paidAt ? desk.payments.find((item) => item.status === "success") ?? null : null) ?? pendingPayment;

  async function pay(instrument: {
    name?: string;
    number?: string;
    expiry?: string;
    cvc?: string;
    email?: string;
    walletCode?: string;
    reference?: string;
  }) {
    if (!desk?.delivery || !choice) return;
    setBusy(true);
    setError("");
    const result = await submitSandboxPayment({
      data: {
        saleId: id,
        billingCountry: desk.delivery.country,
        shippingCountry: desk.delivery.country,
        method: choice.method,
        choice: choice.id,
        idempotencyKey: crypto.randomUUID(),
        instrument,
      },
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setDesk((current) => (current ? { ...current, sale: result.data.sale, payments: result.data.payments } : current));
    setLatest(result.data.payment);
  }

  async function check(paymentId: string) {
    setBusy(true);
    setError("");
    const result = await refreshSandboxPayment({ data: { paymentId } });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setDesk((current) => (current ? { ...current, sale: result.data.sale, payments: result.data.payments } : current));
    setLatest(result.data.payment);
  }

  async function cancel(paymentId: string) {
    setBusy(true);
    setError("");
    const result = await cancelSandboxPayment({ data: { paymentId } });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setDesk((current) => (current ? { ...current, sale: result.data.sale, payments: result.data.payments } : current));
    setLatest(result.data.payment);
  }

  return (
    <BrandGate
      brand={choice.id}
      amount={desk.quote.invoiceLabel}
      title={sale.title}
      defaultName={desk.delivery.recipientName}
      busy={busy}
      error={error}
      payment={shown}
      saleId={id}
      onPay={(instrument) => void pay(instrument)}
      onCheck={(paymentId) => void check(paymentId)}
      onCancel={(paymentId) => void cancel(paymentId)}
    />
  );
}

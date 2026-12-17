import { createFileRoute, Link, Navigate, Outlet, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { PayShell, PaySummary } from "@/components/pay-frame";
import { PayMark } from "@/components/pay-marks";
import { Shell } from "@/components/shell";
import { Button, controlClass } from "@/components/ui";
import { openCheckout, saveDelivery } from "@/lib/maison/api";
import { PAY_CHOICES } from "@/lib/maison/payments/choices";
import type { CheckoutDesk } from "@/lib/maison/payments/view";
import { useHouseProfile } from "@/lib/maison/use-profile";

export const Route = createFileRoute("/pay/$id")({
  component: PayRoute,
});

function PayRoute() {
  const path = useRouterState({ select: (state) => state.location.pathname });
  if (/\/pay\/[^/]+\/m\/[^/]+$/.test(path)) return <Outlet />;
  return <PayPage />;
}

function knownCountry(next: CheckoutDesk): string {
  const code = next.detectedCountry;
  if (code && next.countries.some((item) => item.code === code)) return code;
  return "";
}

function PayPage() {
  const { id } = Route.useParams();
  const { user, isPending } = useHouseProfile();
  const [desk, setDesk] = useState<CheckoutDesk | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [line1, setLine1] = useState("");
  const [line2, setLine2] = useState("");
  const [city, setCity] = useState("");
  const [region, setRegion] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [country, setCountry] = useState("");
  const loaded = useRef(false);
  const countryTouched = useRef(false);

  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    let cancel = false;
    setMissing(false);
    void (async () => {
      const next = await openCheckout({ data: id });
      if (cancel) return;
      if (!next) {
        setMissing(true);
        return;
      }
      setDesk(next);
      if (!loaded.current) {
        const saved = next.delivery;
        setName(saved?.recipientName || next.prefillName);
        setPhone(saved?.phone || next.prefillPhone);
        setLine1(saved?.line1 ?? "");
        setLine2(saved?.line2 ?? "");
        setCity(saved?.city ?? "");
        setRegion(saved?.region ?? "");
        setPostalCode(saved?.postalCode ?? "");
        setCountry(saved?.country ?? knownCountry(next));
        loaded.current = true;
      } else if (!countryTouched.current && !next.delivery) {
        setCountry(knownCountry(next));
      }
    })().catch((err: unknown) => {
      if (!cancel) setError(err instanceof Error ? err.message : "This payment could not be opened");
    });
    return () => {
      cancel = true;
    };
  }, [id, userId]);

  if (isPending || (user && !desk && !missing && !error)) {
    return (
      <Shell>
        <p className="px-4 py-20 text-center text-sm text-muted">Opening the desk…</p>
      </Shell>
    );
  }
  if (!user) return <Navigate to="/login" search={{ redirect: `/pay/${id}`, mode: "in" }} />;

  const sale = desk?.sale ?? null;
  const showAddress = Boolean(desk && (!desk.delivery || editing) && sale && !sale.paidAt && !sale.forfeited);

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const result = await saveDelivery({
      data: {
        saleId: id,
        recipientName: name,
        phone,
        line1,
        line2: line2 || undefined,
        city,
        region: region || undefined,
        postalCode,
        country,
      },
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    const next = await openCheckout({ data: id });
    if (next) setDesk(next);
    setEditing(false);
  }

  return (
    <Shell>
      <PayShell>
        <p className="mt-8 text-xs uppercase tracking-widest text-muted">{showAddress ? "Delivery" : "Payment"}</p>
        <h1 className="mt-3 font-display text-4xl font-medium">{showAddress ? "Where should it be sent?" : "Choose how to pay"}</h1>
        <p className="mt-3 max-w-2xl text-sm leading-7 text-muted">
          {showAddress
            ? "The full delivery address comes before payment."
            : "You choose the method. Location does not pick it. No bank is contacted and no money is taken."}
        </p>
        {error ? <p className="mt-4 text-sm text-wine">{error}</p> : null}
        {missing ? <p className="mt-8 text-sm text-muted">This payment is not on your account.</p> : null}
        {!desk && !missing && !error ? <p className="mt-8 text-sm text-muted">Reading the sale…</p> : null}
        {desk && sale ? (
          <div className="mt-8 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <div className="lg:order-1">
              {sale.forfeited ? (
                <p className="text-sm leading-7 text-muted">The 48-hour window closed without payment, so the piece has been released.</p>
              ) : null}
              {sale.paidAt ? (
                <div className="border border-gold bg-paper p-6">
                  <p className="text-xs uppercase tracking-widest text-gold-ink">Paid</p>
                  <h2 className="mt-2 font-display text-3xl font-medium">Payment recorded</h2>
                  <p className="mt-3 text-sm leading-7 text-muted">The test desk has this sale as paid. No money was taken.</p>
                </div>
              ) : null}
              {showAddress ? (
                <form className="grid gap-4" onSubmit={(event) => void save(event)}>
                  <label className="grid gap-2 text-sm">
                    <span className="font-medium">Full name</span>
                    <input className={controlClass} value={name} autoComplete="name" onChange={(event) => setName(event.target.value)} />
                  </label>
                  <label className="grid gap-2 text-sm">
                    <span className="font-medium">Phone</span>
                    <input className={controlClass} value={phone} autoComplete="tel" inputMode="tel" onChange={(event) => setPhone(event.target.value)} />
                  </label>
                  <label className="grid gap-2 text-sm">
                    <span className="font-medium">Street address</span>
                    <input className={controlClass} value={line1} autoComplete="address-line1" onChange={(event) => setLine1(event.target.value)} />
                  </label>
                  <label className="grid gap-2 text-sm">
                    <span className="font-medium">Apartment, floor, or company</span>
                    <input className={controlClass} value={line2} autoComplete="address-line2" onChange={(event) => setLine2(event.target.value)} />
                  </label>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="grid gap-2 text-sm">
                      <span className="font-medium">City</span>
                      <input className={controlClass} value={city} autoComplete="address-level2" onChange={(event) => setCity(event.target.value)} />
                    </label>
                    <label className="grid gap-2 text-sm">
                      <span className="font-medium">Region</span>
                      <input className={controlClass} value={region} autoComplete="address-level1" onChange={(event) => setRegion(event.target.value)} />
                    </label>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="grid gap-2 text-sm">
                      <span className="font-medium">Postal code</span>
                      <input className={controlClass} value={postalCode} autoComplete="postal-code" onChange={(event) => setPostalCode(event.target.value)} />
                    </label>
                    <label className="grid gap-2 text-sm">
                      <span className="font-medium">Country</span>
                      <select
                        className={controlClass}
                        value={country}
                        autoComplete="country"
                        onChange={(event) => {
                          countryTouched.current = true;
                          setCountry(event.target.value);
                        }}
                      >
                        <option value="">Select a country</option>
                        {desk.countries.map((item) => (
                          <option key={item.code} value={item.code}>
                            {item.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <Button type="submit" disabled={busy || !country}>
                    {busy ? "Saving the address…" : "Continue to payment"}
                  </Button>
                </form>
              ) : null}
              {!showAddress && !sale.paidAt && !sale.forfeited && desk.delivery ? (
                <div className="grid gap-4">
                  <div className="border border-line bg-paper p-4 text-sm leading-6">
                    <p className="font-medium">{desk.delivery.recipientName}</p>
                    <p className="text-muted">{desk.delivery.phone}</p>
                    <p className="text-muted">
                      {desk.delivery.line1}
                      {desk.delivery.line2 ? `, ${desk.delivery.line2}` : ""}
                      {`, ${desk.delivery.city}`}
                      {desk.delivery.region ? `, ${desk.delivery.region}` : ""} {desk.delivery.postalCode}
                    </p>
                    <p className="text-muted">{desk.delivery.countryName}</p>
                    <button type="button" className="mt-2 underline" onClick={() => setEditing(true)}>
                      Change address
                    </button>
                  </div>
                  <ul className="grid gap-2">
                    {PAY_CHOICES.map((choice) => (
                      <li key={choice.id}>
                        <Link
                          to="/pay/$id/m/$method"
                          params={{ id, method: choice.id }}
                          className="flex min-h-14 items-center gap-4 border border-line bg-paper px-4 py-3"
                        >
                          <span className="flex h-9 min-w-28 shrink-0 items-center">
                            <PayMark id={choice.id} />
                          </span>
                          <span className="text-sm font-medium">{choice.label}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <p className="mt-6 text-sm">
                <Link to="/account" className="underline">
                  Back to your account
                </Link>
              </p>
            </div>
            <PaySummary sale={sale} desk={desk} />
          </div>
        ) : null}
      </PayShell>
    </Shell>
  );
}

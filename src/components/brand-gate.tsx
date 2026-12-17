import { Link } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { PayMark } from "@/components/pay-marks";
import { adoptVisitorPlace } from "@/lib/maison/api";
import type { PayChoiceId } from "@/lib/maison/payments/choices";
import type { GatewayId } from "@/lib/maison/payments/geo";
import type { SandboxPaymentView } from "@/lib/maison/payments/view";

type Draft = { name: string; number: string; expiry: string; cvc: string; email: string };

const EMPTY: Draft = { name: "", number: "", expiry: "", cvc: "", email: "" };

export async function pullVisitorPlace(): Promise<boolean> {
  try {
    const found = await askIpwho();
    if (!found) return false;
    const place = await adoptVisitorPlace({ data: found });
    return Boolean(place?.continent);
  } catch {
    return false;
  }
}

async function askIpwho(): Promise<{
  countryCode: string;
  continentCode: string;
  city: string;
  countryName: string;
} | null> {
  try {
    const response = await fetch("https://ipwho.is/", {
      signal: AbortSignal.timeout(4000),
      headers: { accept: "application/json" },
    });
    if (!response.ok) return null;
    const data = (await response.json()) as {
      success?: boolean;
      country_code?: string;
      continent_code?: string;
      city?: string;
      country?: string;
    };
    if (data.success === false) return null;
    const countryCode = String(data.country_code ?? "").toUpperCase();
    const continentCode = String(data.continent_code ?? "").toUpperCase();
    if (!/^[A-Z]{2}$/.test(countryCode)) return null;
    if (!["EU", "NA", "SA", "AS", "AF", "OC", "AN"].includes(continentCode)) return null;
    return {
      countryCode,
      continentCode,
      city: String(data.city ?? "").slice(0, 80),
      countryName: String(data.country ?? "").slice(0, 80),
    };
  } catch {
    return null;
  }
}

export function GatewayMark({ id, light = false }: { id: GatewayId; light?: boolean }) {
  const choice: PayChoiceId = id === "amex" ? "amex" : id === "visa" ? "visa" : id === "apple_pay" ? "apple_pay" : "paypal";
  const mark = <PayMark id={choice} />;
  if (light && id === "visa") return <span className="inline-flex rounded bg-white px-2 py-1">{mark}</span>;
  return mark;
}

export function BrandGate({
  brand,
  amount,
  title,
  defaultName,
  busy,
  error,
  payment,
  saleId,
  onPay,
  onCheck,
  onCancel,
}: {
  brand: PayChoiceId;
  amount: string;
  title: string;
  defaultName: string;
  busy: boolean;
  error: string;
  payment: SandboxPaymentView | null;
  saleId: string;
  onPay: (instrument: { name?: string; number?: string; expiry?: string; cvc?: string; email?: string; walletCode?: string; reference?: string }) => void;
  onCheck: (id: string) => void;
  onCancel: (id: string) => void;
}) {
  const [draft, setDraft] = useState<Draft>({ ...EMPTY, name: defaultName });
  const [sheet, setSheet] = useState(false);

  useEffect(() => {
    setDraft((prev) => (prev.name ? prev : { ...prev, name: defaultName }));
  }, [defaultName]);

  const paid = payment?.status === "success";
  const waiting = payment?.status === "pending";
  const failed = payment?.status === "failed" ? payment.failureReason : "";

  if (brand === "paypal") {
    return (
      <PayPalGate
        amount={amount}
        title={title}
        draft={draft}
        setDraft={setDraft}
        busy={busy}
        error={error || failed || ""}
        payment={payment}
        paid={paid}
        waiting={waiting}
        saleId={saleId}
        onPay={onPay}
        onCheck={onCheck}
        onCancel={onCancel}
      />
    );
  }
  if (brand === "amex") {
    return (
      <AmexGate
        amount={amount}
        title={title}
        draft={draft}
        setDraft={setDraft}
        busy={busy}
        error={error || failed || ""}
        payment={payment}
        paid={paid}
        waiting={waiting}
        saleId={saleId}
        onPay={onPay}
        onCheck={onCheck}
        onCancel={onCancel}
      />
    );
  }
  if (brand === "apple_pay") {
    return (
      <AppleGate
        amount={amount}
        title={title}
        busy={busy}
        error={error || failed || ""}
        payment={payment}
        paid={paid}
        waiting={waiting}
        sheet={sheet}
        setSheet={setSheet}
        saleId={saleId}
        onPay={onPay}
        onCheck={onCheck}
        onCancel={onCancel}
      />
    );
  }
  if (brand === "google_pay") {
    return (
      <GoogleGate
        amount={amount}
        title={title}
        busy={busy}
        error={error || failed || ""}
        payment={payment}
        paid={paid}
        waiting={waiting}
        sheet={sheet}
        setSheet={setSheet}
        saleId={saleId}
        onPay={onPay}
        onCheck={onCheck}
        onCancel={onCancel}
      />
    );
  }
  if (brand === "ideal") {
    return (
      <IdealGate
        amount={amount}
        title={title}
        draft={draft}
        setDraft={setDraft}
        busy={busy}
        error={error || failed || ""}
        payment={payment}
        paid={paid}
        waiting={waiting}
        saleId={saleId}
        onPay={onPay}
        onCheck={onCheck}
        onCancel={onCancel}
      />
    );
  }
  if (brand === "mastercard") {
    return (
      <MastercardGate
        amount={amount}
        title={title}
        draft={draft}
        setDraft={setDraft}
        busy={busy}
        error={error || failed || ""}
        payment={payment}
        paid={paid}
        waiting={waiting}
        saleId={saleId}
        onPay={onPay}
        onCheck={onCheck}
        onCancel={onCancel}
      />
    );
  }
  return (
    <VisaGate
      amount={amount}
      title={title}
      draft={draft}
      setDraft={setDraft}
      busy={busy}
      error={error || failed || ""}
      payment={payment}
      paid={paid}
      waiting={waiting}
      saleId={saleId}
      onPay={onPay}
      onCheck={onCheck}
      onCancel={onCancel}
    />
  );
}

function TestStrip() {
  return (
    <p className="bg-[#111] px-4 py-2 text-center text-[11px] font-semibold uppercase tracking-[0.16em] text-[#f6d56a]">
      Test mode — no real money
    </p>
  );
}

function StatusLine({
  payment,
  paid,
  waiting,
  busy,
  onCheck,
  onCancel,
  buttonClass,
}: {
  payment: SandboxPaymentView | null;
  paid: boolean;
  waiting: boolean;
  busy: boolean;
  onCheck: (id: string) => void;
  onCancel: (id: string) => void;
  buttonClass: string;
}) {
  if (!payment || payment.status === "failed") return null;
  return (
    <div className="mb-5" aria-live="polite">
      <p className="text-2xl font-semibold">{paid ? "Paid" : waiting ? "Waiting" : payment.statusLabel}</p>
      <p className="mt-1 text-sm text-[#687173]">{paid ? "Payment recorded. No money was taken." : "The test desk has not answered yet. No money was taken."}</p>
      {waiting ? (
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" className={buttonClass} disabled={busy} onClick={() => onCheck(payment.id)}>
            {busy ? "Checking…" : "Check"}
          </button>
          <button type="button" className="text-sm underline" disabled={busy} onClick={() => onCancel(payment.id)}>
            Cancel
          </button>
        </div>
      ) : null}
    </div>
  );
}

type CardProps = {
  amount: string;
  title: string;
  draft: Draft;
  setDraft: (next: Draft) => void;
  busy: boolean;
  error: string;
  payment: SandboxPaymentView | null;
  paid: boolean;
  waiting: boolean;
  saleId: string;
  onPay: (instrument: { name?: string; number?: string; expiry?: string; cvc?: string; email?: string; walletCode?: string; reference?: string }) => void;
  onCheck: (id: string) => void;
  onCancel: (id: string) => void;
};

function PayPalGate(props: CardProps) {
  function submit(event: FormEvent) {
    event.preventDefault();
    props.onPay({ email: props.draft.email });
  }
  return (
    <div className="pay-gate min-h-screen w-full max-w-full overflow-x-clip bg-white text-[#2c2e2f]" style={{ fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif' }}>
      <TestStrip />
      <header className="flex h-16 items-center border-b border-[#e6e6e6] px-6">
        <GatewayMark id="paypal" />
      </header>
      <main className="mx-auto w-full max-w-[440px] px-4 py-10">
        <div className="rounded-xl border border-[#eaeced] bg-white p-6 shadow-[0_2px_8px_rgba(0,0,0,0.06)]">
          <p className="text-sm text-[#545d68]">Pay Goharon</p>
          <p className="mt-1 text-[32px] font-semibold leading-tight">{props.amount}</p>
          <p className="mt-1 text-sm text-[#687173]">{props.title}</p>
          <StatusLine {...props} buttonClass="h-10 rounded-full bg-[#0070ba] px-5 text-sm font-semibold text-white disabled:opacity-50" />
          {props.error ? <p className="mt-4 text-sm text-[#d20000]">{props.error}</p> : null}
          {!props.paid && !props.waiting ? (
            <form className="mt-6" onSubmit={submit}>
              <label className="grid gap-2 text-sm font-medium" htmlFor="paypal-email">
                Email
                <input
                  id="paypal-email"
                  className="h-12 rounded-md border border-[#9198a0] px-3 text-base font-normal outline-none focus:border-[#0070ba]"
                  value={props.draft.email}
                  autoComplete="off"
                  spellCheck={false}
                  inputMode="email"
                  onChange={(event) => props.setDraft({ ...props.draft, email: event.target.value })}
                />
              </label>
              <p className="mt-2 text-xs leading-5 text-[#687173]">Sandbox address: buyer@sandbox.goharon.test. No password is asked. PayPal is not contacted.</p>
              <button type="submit" disabled={props.busy} className="mt-4 h-12 w-full rounded-full bg-[#0070ba] text-base font-semibold text-white hover:bg-[#003087] disabled:opacity-50">
                {props.busy ? "Paying…" : "Pay Now"}
              </button>
              <p className="mt-3 text-center text-xs text-[#687173]">fail@sandbox.goharon.test declines. pending@sandbox.goharon.test waits.</p>
            </form>
          ) : null}
        </div>
        <p className="mt-6 text-center text-sm">
          <Link to="/pay/$id" params={{ id: props.saleId }} className="text-[#0070ba]">
            Cancel and return to Goharon
          </Link>
        </p>
      </main>
    </div>
  );
}

function VisaGate(props: CardProps) {
  const digits = props.draft.number.replace(/\D/g, "").slice(0, 16);
  const shown = digits.replace(/(.{4})/g, "$1 ").trim() || "•••• •••• •••• ••••";
  function submit(event: FormEvent) {
    event.preventDefault();
    props.onPay({ name: props.draft.name, number: props.draft.number, expiry: props.draft.expiry, cvc: props.draft.cvc });
  }
  return (
    <div className="pay-gate min-h-screen w-full max-w-full overflow-x-clip bg-[#f4f6f8] text-[#1a1a1a]" style={{ fontFamily: "Arial, Helvetica, sans-serif" }}>
      <TestStrip />
      <header className="flex h-[72px] items-center justify-between bg-[#1434cb] px-6 text-white">
        <GatewayMark id="visa" light />
        <p className="text-sm">Visa checkout</p>
      </header>
      <main className="mx-auto w-full max-w-[440px] px-4 py-8">
        <div className="rounded-2xl bg-gradient-to-br from-[#1a1f71] to-[#1434cb] p-6 text-white shadow-lg">
          <div className="h-8 w-11 rounded bg-gradient-to-br from-[#f3d48a] to-[#b08d2a]" />
          <p className="mt-6 break-all font-mono text-base tracking-wide sm:text-lg">{shown}</p>
          <div className="mt-4 flex items-end justify-between gap-3 text-xs uppercase">
            <span className="min-w-0 flex-1 break-words leading-snug">{props.draft.name || "Name"}</span>
            <span className="shrink-0 text-xl font-black italic tracking-widest">VISA</span>
          </div>
        </div>
        <form className="mt-4 rounded-2xl bg-white p-4 shadow-sm sm:p-6" onSubmit={submit}>
          <p className="text-sm text-[#5c6570]">Pay Goharon</p>
          <p className="mt-1 text-[28px] font-semibold">{props.amount}</p>
          <p className="text-sm text-[#5c6570]">{props.title}</p>
          <div className="mt-4">
            <StatusLine {...props} buttonClass="h-10 rounded-md bg-[#1434cb] px-4 text-sm font-semibold text-white disabled:opacity-50" />
          </div>
          {props.error ? <p className="mt-3 text-sm text-[#c40000]">{props.error}</p> : null}
          {!props.paid && !props.waiting ? (
            <div className="mt-4 grid gap-3">
              <Field label="Name on card" value={props.draft.name} onChange={(name) => props.setDraft({ ...props.draft, name })} />
              <Field label="Card number" value={props.draft.number} inputMode="numeric" onChange={(number) => props.setDraft({ ...props.draft, number })} />
              <div className="grid grid-cols-2 gap-3">
                <Field label="Expiry" value={props.draft.expiry} placeholder="MM/YY" onChange={(expiry) => props.setDraft({ ...props.draft, expiry })} />
                <Field label="CVV" value={props.draft.cvc} inputMode="numeric" onChange={(cvc) => props.setDraft({ ...props.draft, cvc })} />
              </div>
              <p className="text-xs leading-5 text-[#5c6570]">Sandbox Visa: 4242 4242 4242 4242. Any future date. Any code except 000. Real numbers are refused.</p>
              <button type="submit" disabled={props.busy} className="h-12 rounded-md bg-[#1434cb] text-base font-semibold text-white disabled:opacity-50">
                {props.busy ? "Paying…" : "Pay"}
              </button>
            </div>
          ) : null}
        </form>
        <p className="mt-6 text-center text-sm">
          <Link to="/pay/$id" params={{ id: props.saleId }} className="text-[#1434cb]">
            Return to Goharon
          </Link>
        </p>
      </main>
    </div>
  );
}

function AmexGate(props: CardProps) {
  const digits = props.draft.number.replace(/\D/g, "").slice(0, 15);
  const shown = digits ? `${digits.slice(0, 4)} ${digits.slice(4, 10)} ${digits.slice(10)}`.trim() : "•••• •••••• •••••";
  function submit(event: FormEvent) {
    event.preventDefault();
    props.onPay({ name: props.draft.name, number: props.draft.number, expiry: props.draft.expiry, cvc: props.draft.cvc });
  }
  return (
    <div className="pay-gate min-h-screen w-full max-w-full overflow-x-clip bg-[#006fcf] text-white" style={{ fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif' }}>
      <TestStrip />
      <header className="mx-auto w-full max-w-[480px] px-6 py-8">
        <GatewayMark id="amex" light />
        <p className="mt-6 text-sm text-white/80">Pay Goharon</p>
        <p className="mt-1 text-4xl font-light tracking-tight">{props.amount}</p>
        <p className="mt-2 text-sm text-white/80">{props.title}</p>
      </header>
      <main className="mx-auto w-full max-w-[480px] rounded-t-3xl bg-white px-6 py-8 text-[#1a1a1a]">
        <div className="rounded-xl bg-[#006fcf] p-5 text-white">
          <p className="text-[11px] font-semibold tracking-[0.22em]">AMERICAN EXPRESS</p>
          <p className="mt-6 break-all font-mono text-base tracking-wide">{shown}</p>
          <p className="mt-4 break-words text-xs uppercase">{props.draft.name || "Name"}</p>
        </div>
        <form className="mt-6" onSubmit={submit}>
          <StatusLine {...props} buttonClass="h-10 rounded-md bg-[#006fcf] px-4 text-sm font-semibold text-white disabled:opacity-50" />
          {props.error ? <p className="mb-3 text-sm text-[#c40000]">{props.error}</p> : null}
          {!props.paid && !props.waiting ? (
            <div className="grid gap-3">
              <Field label="Name on card" value={props.draft.name} onChange={(name) => props.setDraft({ ...props.draft, name })} />
              <Field label="Card number" value={props.draft.number} inputMode="numeric" onChange={(number) => props.setDraft({ ...props.draft, number })} />
              <div className="grid grid-cols-2 gap-3">
                <Field label="Expiry" value={props.draft.expiry} placeholder="MM/YY" onChange={(expiry) => props.setDraft({ ...props.draft, expiry })} />
                <Field label="CID" value={props.draft.cvc} inputMode="numeric" placeholder="4 digits" onChange={(cvc) => props.setDraft({ ...props.draft, cvc })} />
              </div>
              <p className="text-xs leading-5 text-[#5c6570]">Sandbox American Express: 3782 822463 10005. Any future date. A 4-digit code except 0000. Real numbers are refused.</p>
              <button type="submit" disabled={props.busy} className="h-12 rounded-md bg-[#006fcf] text-base font-semibold text-white disabled:opacity-50">
                {props.busy ? "Paying…" : "Pay"}
              </button>
            </div>
          ) : null}
        </form>
        <p className="mt-6 text-center text-sm">
          <Link to="/pay/$id" params={{ id: props.saleId }} className="text-[#006fcf]">
            Return to Goharon
          </Link>
        </p>
        <p className="mt-4 text-center text-xs text-[#687173]">American Express is not contacted. This is a sandbox card form.</p>
      </main>
    </div>
  );
}

function AppleGate({
  amount,
  title,
  busy,
  error,
  payment,
  paid,
  waiting,
  sheet,
  setSheet,
  saleId,
  onPay,
  onCheck,
  onCancel,
}: {
  amount: string;
  title: string;
  busy: boolean;
  error: string;
  payment: SandboxPaymentView | null;
  paid: boolean;
  waiting: boolean;
  sheet: boolean;
  setSheet: (open: boolean) => void;
  saleId: string;
  onPay: (instrument: { walletCode?: string }) => void;
  onCheck: (id: string) => void;
  onCancel: (id: string) => void;
}) {
  return (
    <div className="pay-gate min-h-screen w-full max-w-full overflow-x-clip bg-white text-black" style={{ fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }}>
      <TestStrip />
      <header className="flex h-12 items-center justify-center border-b border-[#d2d2d7] text-[17px] font-semibold">Goharon</header>
      <main className="mx-auto flex w-full max-w-[400px] flex-col items-center px-6 pt-16 text-center">
        <p className="text-[13px] text-[#6e6e73]">{title}</p>
        <p className="mt-2 text-[40px] font-semibold tracking-tight">{amount}</p>
        <div className="mt-8 w-full text-left">
          <StatusLine
            payment={payment}
            paid={paid}
            waiting={waiting}
            busy={busy}
            onCheck={onCheck}
            onCancel={onCancel}
            buttonClass="h-10 rounded-lg bg-black px-4 text-sm font-semibold text-white disabled:opacity-50"
          />
        </div>
        {error ? <p className="mt-4 text-sm text-[#d70015]">{error}</p> : null}
        {!paid && !waiting ? (
          <button
            type="button"
            className="mt-8 flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-black text-[19px] font-medium text-white disabled:opacity-50"
            onClick={() => setSheet(true)}
          >
            <AppleGlyph />
            Pay
          </button>
        ) : null}
        <p className="mt-4 text-[12px] leading-5 text-[#6e6e73]">Sandbox only. Face ID and Touch ID are not used. Apple is not contacted.</p>
        <Link to="/pay/$id" params={{ id: saleId }} className="mt-8 text-[15px] text-[#0071e3]">
          Return to Goharon
        </Link>
      </main>
      {sheet && !paid ? (
        <div className="fixed inset-0 z-20 flex items-end justify-center bg-black/40" role="dialog" aria-modal="true" aria-label="Sandbox confirmation">
          <div className="w-full max-w-md rounded-t-2xl bg-[#f5f5f7] p-4 pb-8">
            <div className="rounded-2xl bg-white p-5 text-left">
              <div className="flex items-center justify-between">
                <p className="text-[17px] font-semibold">Goharon</p>
                <button type="button" className="text-[15px] text-[#0071e3]" onClick={() => setSheet(false)}>
                  Close
                </button>
              </div>
              <p className="mt-4 text-[28px] font-semibold tracking-tight">{amount}</p>
              <p className="mt-1 text-[13px] text-[#6e6e73]">{title}</p>
              <p className="mt-4 text-[13px] leading-5 text-[#6e6e73]">Confirm this sandbox payment. No biometric check runs, and no wallet is opened.</p>
              <button
                type="button"
                disabled={busy}
                className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-black text-[17px] font-medium text-white disabled:opacity-50"
                onClick={() => onPay({ walletCode: "TEST-OK" })}
              >
                <AppleGlyph />
                {busy ? "Paying…" : "Pay"}
              </button>
              <div className="mt-3 flex justify-between text-[13px] text-[#0071e3]">
                <button type="button" disabled={busy} onClick={() => onPay({ walletCode: "TEST-FAIL" })}>
                  Decline test
                </button>
                <button type="button" disabled={busy} onClick={() => onPay({ walletCode: "TEST-WAIT" })}>
                  Leave waiting
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function MastercardGate(props: CardProps) {
  const digits = props.draft.number.replace(/\D/g, "").slice(0, 16);
  const shown = digits.replace(/(.{4})/g, "$1 ").trim() || "•••• •••• •••• ••••";
  function submit(event: FormEvent) {
    event.preventDefault();
    props.onPay({ name: props.draft.name, number: props.draft.number, expiry: props.draft.expiry, cvc: props.draft.cvc });
  }
  return (
    <div className="pay-gate min-h-screen w-full max-w-full overflow-x-clip bg-[#f6f7f8] text-[#141414]" style={{ fontFamily: "Arial, Helvetica, sans-serif" }}>
      <TestStrip />
      <header className="flex h-[72px] items-center justify-between bg-[#1a1a1a] px-6 text-white">
        <PayMark id="mastercard" />
        <p className="text-sm">Mastercard</p>
      </header>
      <main className="mx-auto w-full max-w-[440px] px-4 py-8">
        <div className="rounded-2xl bg-gradient-to-br from-[#1a1a1a] to-[#3a3a3a] p-6 text-white shadow-lg">
          <p className="break-all font-mono text-base tracking-wide">{shown}</p>
          <div className="mt-6 flex items-end justify-between gap-3">
            <span className="min-w-0 flex-1 break-words text-xs uppercase">{props.draft.name || "Name"}</span>
            <PayMark id="mastercard" />
          </div>
        </div>
        <form className="mt-4 rounded-2xl bg-white p-4 shadow-sm sm:p-6" onSubmit={submit}>
          <p className="text-sm text-[#5c6570]">Pay Goharon</p>
          <p className="mt-1 text-[28px] font-semibold">{props.amount}</p>
          <p className="text-sm text-[#5c6570]">{props.title}</p>
          <div className="mt-4">
            <StatusLine {...props} buttonClass="h-10 rounded-md bg-[#141414] px-4 text-sm font-semibold text-white disabled:opacity-50" />
          </div>
          {props.error ? <p className="mt-3 text-sm text-[#c40000]">{props.error}</p> : null}
          {!props.paid && !props.waiting ? (
            <div className="mt-4 grid gap-3">
              <Field label="Name on card" value={props.draft.name} onChange={(name) => props.setDraft({ ...props.draft, name })} />
              <Field label="Card number" value={props.draft.number} inputMode="numeric" onChange={(number) => props.setDraft({ ...props.draft, number })} />
              <div className="grid grid-cols-2 gap-3">
                <Field label="Expiry" value={props.draft.expiry} placeholder="MM/YY" onChange={(expiry) => props.setDraft({ ...props.draft, expiry })} />
                <Field label="CVC" value={props.draft.cvc} inputMode="numeric" onChange={(cvc) => props.setDraft({ ...props.draft, cvc })} />
              </div>
              <p className="text-xs leading-5 text-[#5c6570]">Sandbox Mastercard: 5555 5555 5555 4444. Any future date. Any code except 000. Real numbers are refused.</p>
              <button type="submit" disabled={props.busy} className="h-12 rounded-md bg-[#eb001b] text-base font-semibold text-white disabled:opacity-50">
                {props.busy ? "Paying…" : "Pay"}
              </button>
            </div>
          ) : null}
        </form>
        <p className="mt-6 text-center text-sm">
          <Link to="/pay/$id" params={{ id: props.saleId }} className="text-[#eb001b]">
            Return to Goharon
          </Link>
        </p>
      </main>
    </div>
  );
}

function GoogleGate({
  amount,
  title,
  busy,
  error,
  payment,
  paid,
  waiting,
  sheet,
  setSheet,
  saleId,
  onPay,
  onCheck,
  onCancel,
}: {
  amount: string;
  title: string;
  busy: boolean;
  error: string;
  payment: SandboxPaymentView | null;
  paid: boolean;
  waiting: boolean;
  sheet: boolean;
  setSheet: (open: boolean) => void;
  saleId: string;
  onPay: (instrument: { walletCode?: string }) => void;
  onCheck: (id: string) => void;
  onCancel: (id: string) => void;
}) {
  return (
    <div className="pay-gate min-h-screen w-full max-w-full overflow-x-clip bg-white text-[#202124]" style={{ fontFamily: "Arial, Helvetica, sans-serif" }}>
      <TestStrip />
      <header className="flex h-16 items-center justify-center border-b border-[#e8eaed]">
        <PayMark id="google_pay" />
      </header>
      <main className="mx-auto flex w-full max-w-[400px] flex-col items-center px-6 pt-16 text-center">
        <p className="text-[13px] text-[#5f6368]">{title}</p>
        <p className="mt-2 text-[40px] font-medium tracking-tight">{amount}</p>
        <div className="mt-8 w-full text-left">
          <StatusLine
            payment={payment}
            paid={paid}
            waiting={waiting}
            busy={busy}
            onCheck={onCheck}
            onCancel={onCancel}
            buttonClass="h-10 rounded-full bg-[#1a73e8] px-4 text-sm font-medium text-white disabled:opacity-50"
          />
        </div>
        {error ? <p className="mt-4 text-sm text-[#d93025]">{error}</p> : null}
        {!paid && !waiting ? (
          <button
            type="button"
            className="mt-8 flex h-12 w-full items-center justify-center rounded-full bg-black text-[16px] font-medium text-white disabled:opacity-50"
            onClick={() => setSheet(true)}
          >
            Pay
          </button>
        ) : null}
        <p className="mt-4 text-[12px] leading-5 text-[#5f6368]">Sandbox only. Google Pay is not opened and no wallet is charged.</p>
        <Link to="/pay/$id" params={{ id: saleId }} className="mt-8 text-[15px] text-[#1a73e8]">
          Return to Goharon
        </Link>
      </main>
      {sheet && !paid ? (
        <div className="fixed inset-0 z-20 flex items-end justify-center bg-black/40" role="dialog" aria-modal="true" aria-label="Sandbox confirmation">
          <div className="w-full max-w-md rounded-t-2xl bg-[#f8f9fa] p-4 pb-8">
            <div className="rounded-2xl bg-white p-5 text-left">
              <div className="flex items-center justify-between">
                <PayMark id="google_pay" />
                <button type="button" className="text-[15px] text-[#1a73e8]" onClick={() => setSheet(false)}>
                  Close
                </button>
              </div>
              <p className="mt-4 text-[28px] font-medium tracking-tight">{amount}</p>
              <p className="mt-1 text-[13px] text-[#5f6368]">{title}</p>
              <p className="mt-4 text-[13px] leading-5 text-[#5f6368]">Confirm this sandbox payment. No Google account is used.</p>
              <button
                type="button"
                disabled={busy}
                className="mt-5 h-12 w-full rounded-full bg-[#1a73e8] text-[16px] font-medium text-white disabled:opacity-50"
                onClick={() => onPay({ walletCode: "TEST-OK" })}
              >
                {busy ? "Paying…" : "Pay"}
              </button>
              <div className="mt-3 flex justify-between text-[13px] text-[#1a73e8]">
                <button type="button" disabled={busy} onClick={() => onPay({ walletCode: "TEST-FAIL" })}>
                  Decline test
                </button>
                <button type="button" disabled={busy} onClick={() => onPay({ walletCode: "TEST-WAIT" })}>
                  Leave waiting
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function IdealGate(props: CardProps) {
  const [code, setCode] = useState("SANDBOX-OK");
  function submit(event: FormEvent) {
    event.preventDefault();
    props.onPay({ name: props.draft.name, reference: code });
  }
  return (
    <div className="pay-gate min-h-screen w-full max-w-full overflow-x-clip bg-[#f7f7f8] text-[#1a1a1a]" style={{ fontFamily: "Arial, Helvetica, sans-serif" }}>
      <TestStrip />
      <header className="flex h-16 items-center justify-center border-b border-[#e6e6e6] bg-white">
        <PayMark id="ideal" />
      </header>
      <main className="mx-auto w-full max-w-[440px] px-4 py-8">
        <div className="rounded-2xl bg-white p-6 shadow-sm">
          <p className="text-sm text-[#5c6570]">Pay Goharon</p>
          <p className="mt-1 text-[28px] font-semibold">{props.amount}</p>
          <p className="text-sm text-[#5c6570]">{props.title}</p>
          <div className="mt-4">
            <StatusLine {...props} buttonClass="h-10 rounded-md bg-[#c9187d] px-4 text-sm font-semibold text-white disabled:opacity-50" />
          </div>
          {props.error ? <p className="mt-3 text-sm text-[#c40000]">{props.error}</p> : null}
          {!props.paid && !props.waiting ? (
            <form className="mt-4 grid gap-3" onSubmit={submit}>
              <Field label="Name" value={props.draft.name} onChange={(name) => props.setDraft({ ...props.draft, name })} />
              <label className="grid gap-1 text-sm">
                <span className="font-medium">Sandbox reference</span>
                <select className="h-12 rounded-md border border-[#d0d5dd] px-3 text-base" value={code} onChange={(event) => setCode(event.target.value)}>
                  <option value="SANDBOX-OK">SANDBOX-OK — confirms</option>
                  <option value="SANDBOX-FAIL">SANDBOX-FAIL — declines</option>
                  <option value="SANDBOX-WAIT">SANDBOX-WAIT — waits</option>
                </select>
              </label>
              <p className="text-xs leading-5 text-[#5c6570]">iDEAL is not opened. No bank account is stored. Only the three sandbox references are accepted.</p>
              <button type="submit" disabled={props.busy} className="h-12 rounded-md bg-[#c9187d] text-base font-semibold text-white disabled:opacity-50">
                {props.busy ? "Paying…" : "Pay"}
              </button>
            </form>
          ) : null}
        </div>
        <p className="mt-6 text-center text-sm">
          <Link to="/pay/$id" params={{ id: props.saleId }} className="text-[#c9187d]">
            Return to Goharon
          </Link>
        </p>
      </main>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  inputMode,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  inputMode?: "numeric" | "text";
}) {
  return (
    <label className="grid gap-1 text-sm">
      <span className="font-medium">{label}</span>
      <input
        className="h-12 w-full min-w-0 rounded-md border border-[#d0d5dd] px-3 text-base outline-none focus:border-[#1434cb]"
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        inputMode={inputMode}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function AppleGlyph() {
  return (
    <svg viewBox="0 0 14 18" className="h-[18px] w-[14px]" aria-hidden="true">
      <path
        fill="currentColor"
        d="M11.2 9.5c0-2 1.6-3 1.7-3.1-1-1.4-2.4-1.6-2.9-1.6-1.2-.1-2.4.7-3 .7s-1.6-.7-2.6-.7c-1.4 0-2.6.8-3.3 2-1.4 2.4-.4 6 .1 7.9.5 1 1.1 2.1 1.9 2.1.8 0 1.1-.5 2.1-.5s1.2.5 2.1.5 1.4-1 1.9-2c.6-1 1-1.9 1-2 0-.1-1.9-.8-2-3.3zM9.4 3.7c.4-.5.7-1.2.6-1.9-.6 0-1.4.4-1.8.9-.4.5-.7 1.2-.6 1.9.7.1 1.4-.3 1.8-.9z"
      />
    </svg>
  );
}

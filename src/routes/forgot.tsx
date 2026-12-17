import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Shell } from "@/components/shell";
import { checkResetCode, requestResetCode, resetPasswordWithCode } from "@/lib/maison/api";

export const Route = createFileRoute("/forgot")({
  validateSearch: (search: Record<string, unknown>) => ({
    code: typeof search.code === "string" && /^\d{6}$/.test(search.code) ? search.code : "",
    email: typeof search.email === "string" ? search.email.trim().slice(0, 254) : "",
  }),
  component: ForgotPage,
});

function ForgotPage() {
  const search = Route.useSearch();
  const [step, setStep] = useState<"email" | "code" | "password" | "done">("email");
  const [email, setEmail] = useState("");
  const [digits, setDigits] = useState(["", "", "", "", "", ""]);
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [pending, setPending] = useState(false);
  const [mark, setMark] = useState<"idle" | "ok" | "bad">("idle");
  const [shown, setShown] = useState(0);
  const boxes = useRef<Array<HTMLInputElement | null>>([]);
  const opened = useRef(false);
  const wave = useRef(0);
  const code = digits.join("");

  useEffect(() => {
    if (opened.current || !search.code || !search.email) return;
    opened.current = true;
    setEmail(search.email);
    setDigits(search.code.split(""));
    setStep("code");
    void navigator.clipboard?.writeText(search.code).then(() => setCopied(true)).catch(() => undefined);
    void checkResetCode({ data: { email: search.email, code: search.code } })
      .then((result) => {
        if (!result.ok) {
          setError(result.error);
          setMark("bad");
        } else setMark("ok");
        for (let i = 1; i <= 6; i += 1) window.setTimeout(() => setShown(i), i * 160);
        if (result.ok) window.setTimeout(() => setStep("password"), 6 * 160 + 360);
      })
      .catch(() => setError("That code could not be checked. Try again."));
  }, [search.code, search.email]);

  async function sendCode(event?: FormEvent) {
    event?.preventDefault();
    setError("");
    setPending(true);
    const result = await requestResetCode({ data: email.trim() }).catch(() => ({
      ok: false as const,
      error: "The code could not be sent. Try again.",
    }));
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setDigits(["", "", "", "", "", ""]);
    setMark("idle");
    setShown(0);
    setStep("code");
    window.setTimeout(() => boxes.current[0]?.focus(), 50);
  }

  function paint(kind: "ok" | "bad") {
    const token = ++wave.current;
    setMark(kind);
    setShown(0);
    for (let i = 1; i <= 6; i += 1) {
      window.setTimeout(() => {
        if (wave.current === token) setShown(i);
      }, i * 160);
    }
    if (kind === "ok") {
      window.setTimeout(() => {
        if (wave.current === token) setStep("password");
      }, 6 * 160 + 360);
    }
  }

  async function acceptCode(address: string, next: string[]) {
    const joined = next.join("");
    if (joined.length !== 6 || next.some((digit) => !digit)) return;
    setPending(true);
    setError("");
    const result = await checkResetCode({ data: { email: address.trim(), code: joined } }).catch(() => ({
      ok: false as const,
      error: "That code could not be checked. Try again.",
    }));
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      paint("bad");
      return;
    }
    setError("");
    paint("ok");
  }

  function putDigit(index: number, value: string) {
    wave.current += 1;
    setMark("idle");
    setShown(0);
    setError("");
    const only = value.replace(/\D/g, "");
    if (only.length > 1) {
      const filled = ["", "", "", "", "", ""];
      only.slice(0, 6).split("").forEach((char, i) => {
        filled[i] = char;
      });
      setDigits(filled);
      boxes.current[Math.min(only.length, 5)]?.focus();
      void acceptCode(email, filled);
      return;
    }
    const copy = [...digits];
    copy[index] = only;
    setDigits(copy);
    if (only && index < 5) boxes.current[index + 1]?.focus();
    if (only) void acceptCode(email, copy);
  }

  async function changePassword(event: FormEvent) {
    event.preventDefault();
    if (password.length < 8) {
      setError("The new password needs at least 8 characters.");
      return;
    }
    if (password !== again) {
      setError("The two passwords do not match.");
      return;
    }
    setError("");
    setPending(true);
    const result = await resetPasswordWithCode({ data: { email: email.trim(), code, password } }).catch(() => ({
      ok: false as const,
      error: "The password was not changed. Try again.",
    }));
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setStep("done");
  }

  if (step === "email") {
    return (
      <Shell>
        <form onSubmit={(event) => void sendCode(event)} className="mx-auto max-w-md px-4 py-20">
          <p className="text-[11px] uppercase tracking-[0.22em] text-neutral-500">Goharon</p>
          <h1 className="mt-3 font-serif text-4xl">Forgot your password?</h1>
          <p className="mt-4 text-sm leading-6 text-neutral-600">
            Enter the email on the account. A six-digit code will arrive. It works for 15 minutes.
          </p>
          <label className="mt-10 block text-[11px] uppercase tracking-[0.16em] text-neutral-500" htmlFor="reset-email">
            Email
          </label>
          <input
            id="reset-email"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="mt-2 w-full border-b border-neutral-400 bg-transparent py-2 text-base outline-none"
          />
          {error ? <p className="mt-4 text-sm text-red-700">{error}</p> : null}
          <button type="submit" disabled={pending} className="mt-10 bg-black px-10 py-3 text-[11px] uppercase tracking-[0.2em] text-white disabled:opacity-50">
            {pending ? "Please wait" : "Done"}
          </button>
        </form>
      </Shell>
    );
  }

  if (step === "password") {
    return (
      <Shell>
        <form onSubmit={(event) => void changePassword(event)} className="mx-auto max-w-md px-4 py-20">
          <button type="button" onClick={() => setStep("code")} className="text-sm text-neutral-500">
            ← Back
          </button>
          <h1 className="mt-6 font-serif text-4xl">Choose a password</h1>
          <p className="mt-4 text-sm leading-6 text-neutral-600">The code is confirmed. Set the password you want to use.</p>
          <label className="mt-10 block text-[11px] uppercase tracking-[0.16em] text-neutral-500" htmlFor="new-password">
            New password
          </label>
          <input
            id="new-password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="mt-2 w-full border-b border-neutral-400 bg-transparent py-2 text-base outline-none"
          />
          <label className="mt-8 block text-[11px] uppercase tracking-[0.16em] text-neutral-500" htmlFor="new-password-again">
            Repeat password
          </label>
          <input
            id="new-password-again"
            type="password"
            autoComplete="new-password"
            minLength={8}
            value={again}
            onChange={(event) => setAgain(event.target.value)}
            className="mt-2 w-full border-b border-neutral-400 bg-transparent py-2 text-base outline-none"
          />
          {error ? <p className="mt-4 text-sm text-red-700">{error}</p> : null}
          <button type="submit" disabled={pending} className="mt-10 bg-black px-10 py-3 text-[11px] uppercase tracking-[0.2em] text-white disabled:opacity-50">
            {pending ? "Please wait" : "Change password"}
          </button>
        </form>
      </Shell>
    );
  }

  if (step === "done") {
    return (
      <Shell>
        <div className="mx-auto max-w-md px-4 py-20 text-center">
          <h1 className="font-serif text-4xl">Password changed</h1>
          <p className="mt-4 text-sm leading-6 text-neutral-600">You can sign in with the new password.</p>
          <Link to="/login" search={{ redirect: "/", mode: "in" }} className="mt-10 inline-block bg-black px-10 py-3 text-[11px] uppercase tracking-[0.2em] text-white">
            Sign in
          </Link>
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <style>{`@keyframes code-pop{0%{transform:scale(.86)}60%{transform:scale(1.08)}100%{transform:scale(1)}}`}</style>
      <form className="mx-auto flex min-h-[70vh] max-w-md flex-col bg-white px-6 py-16 text-ink" onSubmit={(event) => event.preventDefault()}>
        <button type="button" onClick={() => setStep("email")} className="self-start text-sm text-neutral-500">
          ← Back
        </button>
        <div className="mx-auto mt-8 flex h-16 w-16 items-center justify-center rounded-2xl border border-neutral-200 bg-neutral-50 text-2xl">
          <span aria-hidden>✉</span>
        </div>
        <h1 className="mt-6 text-center font-serif text-3xl">Enter code</h1>
        <p className="mt-2 text-center text-sm leading-6 text-neutral-600">
          We sent a code to {email.trim()}. It works for 15 minutes.
        </p>
        {copied ? <p className="mt-3 text-center text-sm text-emerald-700">Code copied.</p> : null}
        <div className="mt-8 flex justify-center gap-2">
          {digits.map((digit, index) => (
            <input
              key={index}
              ref={(node) => {
                boxes.current[index] = node;
              }}
              inputMode="numeric"
              autoComplete={index === 0 ? "one-time-code" : "off"}
              maxLength={index === 0 ? 6 : 1}
              value={digit}
              aria-label={`Digit ${index + 1}`}
              onChange={(event) => putDigit(index, event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Backspace" && !digits[index] && index > 0) boxes.current[index - 1]?.focus();
              }}
              className={`h-14 w-11 rounded-lg border bg-white text-center text-xl text-ink outline-none ${
                mark !== "idle" && index < shown
                  ? mark === "ok"
                    ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                    : "border-red-600 bg-red-50 text-red-700"
                  : "border-neutral-300"
              }`}
              style={mark !== "idle" && index < shown ? { animation: "code-pop 320ms ease" } : undefined}
            />
          ))}
        </div>
        <button type="button" className="mt-6 text-center text-sm text-neutral-600 underline" onClick={() => void sendCode()} disabled={pending}>
          Send a new code
        </button>
        {error ? <p className="mt-4 text-center text-sm text-red-700">{error}</p> : null}
        {pending ? <p className="mt-4 text-center text-sm text-neutral-500">Checking the code…</p> : null}
      </form>
    </Shell>
  );
}
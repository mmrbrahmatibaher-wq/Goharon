import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Shell } from "@/components/shell";
import { confirmEmail } from "@/lib/maison/api";

export const Route = createFileRoute("/verify-email")({
  validateSearch: (search: Record<string, unknown>) => ({
    token: typeof search.token === "string" ? search.token.slice(0, 200) : "",
  }),
  component: VerifyEmailPage,
});

type Verdict = { ok: true } | { ok: false; error: string };

/** One in-flight confirmation per token, so a dev remount cannot spend the link twice. */
const inflight = new Map<string, Promise<Verdict>>();

function confirmOnce(token: string): Promise<Verdict> {
  const existing = inflight.get(token);
  if (existing) return existing;
  const job = confirmEmail({ data: token })
    .then((result) => result)
    .catch(() => ({ ok: false as const, error: "The house could not confirm this link. Try again in a moment." }))
    .then((result) => {
      if (!result.ok && /could not confirm this link/i.test(result.error)) inflight.delete(token);
      return result;
    });
  inflight.set(token, job);
  return job;
}

function VerifyEmailPage() {
  const { token } = Route.useSearch();
  const [message, setMessage] = useState(token ? "Confirming your email…" : "This link is not valid.");
  const [ok, setOk] = useState(false);

  useEffect(() => {
    if (!token) return;
    let cancel = false;
    void confirmOnce(token).then((result) => {
      if (cancel) return;
      if (result.ok) {
        setOk(true);
        setMessage("Your email is confirmed. You can place bids, and the welcome letter is on its way.");
      } else {
        setOk(false);
        setMessage(result.error);
      }
    });
    return () => {
      cancel = true;
    };
  }, [token]);

  return (
    <Shell>
      <div className="mx-auto max-w-xl px-4 py-16 sm:py-20">
        <p className="font-display tracking-widest text-gold-ink">Goharon</p>
        <h1 className="mt-3 text-3xl font-medium">Email confirmation</h1>
        <p className="mt-4 text-sm leading-6" role="status">
          {message}
        </p>
        <Link to={ok ? "/account" : "/login"} className="mt-8 inline-flex min-h-11 items-center text-sm underline">
          {ok ? "Go to your account" : "Sign in"}
        </Link>
      </div>
    </Shell>
  );
}

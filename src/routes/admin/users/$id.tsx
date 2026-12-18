import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { Shell } from "@/components/shell";
import { Button } from "@/components/ui";
import { decideApplication, getPerson, setFulfillment } from "@/lib/maison/api";
import { phaseLabel } from "@/lib/maison/catalog";
import { formatWhen, usd } from "@/lib/maison/format";
import { isPrincipalEmail } from "@/lib/maison/principal";
import { phoneCountry } from "@/lib/maison/phone-country";
import type { PersonFile } from "@/lib/maison/types";
import { useHouseProfile } from "@/lib/maison/use-profile";

export const Route = createFileRoute("/admin/users/$id")({
  component: PersonPage,
});

function PersonPage() {
  const { id } = Route.useParams();
  const { user, profile, isPending } = useHouseProfile();
  const [person, setPerson] = useState<PersonFile | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (profile?.role !== "admin") return;
    let cancel = false;
    getPerson({ data: id })
      .then((next) => {
        if (!cancel) setPerson(next);
      })
      .catch((err: unknown) => {
        if (!cancel) setError(err instanceof Error ? err.message : "This account could not be opened");
      });
    return () => {
      cancel = true;
    };
  }, [id, profile?.role]);

  function decide(decision: "approved" | "rejected") {
    setBusy(true);
    setError("");
    setNote("");
    void decideApplication({ data: { id, decision } })
      .then((result) => {
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setNote(decision === "approved" ? "Approved. The approval email was sent." : "The request was rejected.");
        return getPerson({ data: id }).then(setPerson);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "The decision was not saved"))
      .finally(() => setBusy(false));
  }

  if (isPending) return <Shell><p className="px-4 py-20 text-center">Checking access…</p></Shell>;
  if (!user) return <RedirectToSignIn />;
  if (profile && profile.role !== "admin") {
    return (
      <Shell>
        <p className="px-4 py-20 text-center">Only the house desk can open an account.</p>
      </Shell>
    );
  }

  return (
    <Shell>
      <div className="mx-auto max-w-3xl px-4 py-12">
        <Link to="/admin/users" className="text-sm text-muted">
          All accounts
        </Link>
        {error ? <p className="mt-4 text-sm text-wine">{error}</p> : null}
        {!person ? <p className="mt-8 text-sm text-muted">Reading the account…</p> : null}
        {person ? (
          <>
            <h1 className="mt-3 font-display text-4xl font-medium">{person.name || "Unnamed"}</h1>
            <dl className="mt-6 grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted">Email</dt>
                <dd>{person.email}</dd>
              </div>
              <div>
                <dt className="text-muted">Phone</dt>
                <dd>{person.phone ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-muted">Phone country</dt>
                <dd>{phoneCountry(person.phone) ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-muted">Country</dt>
                <dd>{person.country ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-muted">Postal code</dt>
                <dd>{person.postalCode ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-muted">{person.documentKind === "id_card" ? "Identity card" : person.documentKind === "passport" ? "Passport" : "Identity document"}</dt>
                <dd>{person.documentNumber ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-muted">Face check</dt>
                <dd>
                  {person.faceStatus === "passed" && person.faceHuman != null
                    ? `${Math.round(person.faceHuman * 100)}% live person · about ${Math.round(person.faceAge ?? 0)} years`
                    : "Not recorded"}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-muted">Home address</dt>
                <dd>{person.address ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-muted">Bank card</dt>
                <dd>{person.cardLast4 ? `···· ${person.cardLast4}` : "Not given. The full number is never stored."}</dd>
              </div>
              <div>
                <dt className="text-muted">First name</dt>
                <dd>{person.firstName ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-muted">Last name</dt>
                <dd>{person.lastName ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-muted">Occupation</dt>
                <dd>{person.occupation ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-muted">Monthly income</dt>
                <dd>{person.monthlyIncome ? `$${person.monthlyIncome}` : "—"}</dd>
              </div>
              <div>
                <dt className="text-muted">Role</dt>
                <dd>{person.role === "admin" ? "Administrator" : "Member"}</dd>
              </div>
              <div>
                <dt className="text-muted">Status</dt>
                <dd>
                  {isPrincipalEmail(person.email)
                    ? "Always active"
                    : person.accountStatus === "pending"
                    ? "Awaiting approval"
                    : person.accountStatus === "rejected"
                      ? "Rejected"
                      : person.suspended
                        ? "Suspended"
                        : "Active"}
                </dd>
              </div>
            </dl>
            {person.documentCaptureId || person.faceCaptureId ? (
              <div className="mt-8">
                <h2 className="font-display text-3xl">Identity scans</h2>
                <p className="mt-2 text-xs leading-5 text-muted">
                  The percentage is the on-device face model, not a government check. Review the photographs before you approve the account.
                </p>
                {person.documentCaptureId ? (
                  <img
                    src={`/api/identity-photo?id=${encodeURIComponent(person.documentCaptureId)}&slot=document`}
                    alt="Identity document"
                    className="mt-4 max-h-72 border border-line"
                  />
                ) : null}
                {person.faceCaptureId ? (
                  <div className="mt-4 grid grid-cols-3 gap-2">
                    {(["right", "front", "left"] as const).map((slot) => (
                      <figure key={slot}>
                        <img
                          src={`/api/identity-photo?id=${encodeURIComponent(person.faceCaptureId ?? "")}&slot=${slot}`}
                          alt=""
                          className="aspect-[3/4] w-full border border-line object-cover"
                        />
                        <figcaption className="mt-1 text-xs text-muted">{slot === "right" ? "Right" : slot === "left" ? "Left" : "Front"}</figcaption>
                      </figure>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
            {person.role !== "admin" && !isPrincipalEmail(person.email) ? (
              <div className="mt-8 flex flex-wrap gap-3">
                <Button type="button" disabled={busy || person.accountStatus === "approved"} onClick={() => decide("approved")}>
                  Approve and open the account
                </Button>
                <Button type="button" tone="ghost" disabled={busy || person.accountStatus === "rejected"} onClick={() => decide("rejected")}>
                  Reject request
                </Button>
              </div>
            ) : null}
            {note ? <p className="mt-4 text-sm">{note}</p> : null}
            {error ? <p className="mt-4 text-sm text-wine">{error}</p> : null}
            <h2 className="mt-12 font-display text-3xl">Auctions won</h2>
            <ul className="mt-4 divide-y divide-line border-y border-line text-sm">
              {person.purchases.map((item) => (
                <li key={item.id} className="grid gap-2 py-3 sm:grid-cols-[1fr_auto_auto] sm:items-center">
                  <span>
                    {item.title}
                    <span className="mt-1 block text-xs text-muted tabular-nums">
                      {usd(item.amount)} · {formatWhen(item.endedAt)}
                    </span>
                  </span>
                  {item.forfeitedAt ? (
                    <span className="text-xs text-wine">Not paid within 48 hours. The piece was taken back.</span>
                  ) : (
                    <select
                      aria-label={`Status of ${item.title}`}
                      className="min-h-11 border border-line bg-paper px-2 text-sm"
                      value={item.fulfillment === "forfeited" ? "awaiting_payment" : item.fulfillment}
                      onChange={(event) => {
                        const status = event.target.value as "awaiting_payment" | "paid" | "packing" | "shipping" | "delivered";
                        if (!window.confirm(`Change this auction to ${status.replaceAll("_", " ")}?`)) return;
                        const reason = window.prompt("Reason (at least 5 characters, kept in the audit log):");
                        if (!reason || reason.trim().length < 5) {
                          if (reason != null) setError("Give a reason of at least 5 characters. It is kept in the audit log.");
                          return;
                        }
                        setBusy(true);
                        void setFulfillment({ data: { id: item.id, status, reason: reason.trim() } })
                          .then((result) => {
                            if (!result.ok) setError(result.error);
                            else return getPerson({ data: id }).then(setPerson);
                          })
                          .catch((err: unknown) => setError(err instanceof Error ? err.message : "The status was not saved"))
                          .finally(() => setBusy(false));
                      }}
                    >
                      <option value="awaiting_payment">Awaiting payment</option>
                      <option value="paid">Paid</option>
                      <option value="packing">Packing</option>
                      <option value="shipping">Shipping</option>
                      <option value="delivered">Delivered</option>
                    </select>
                  )}
                </li>
              ))}
              {person.purchases.length === 0 ? <li className="py-3 text-muted">No wins yet.</li> : null}
            </ul>
            <h2 className="mt-12 font-display text-3xl">Bids</h2>
            <ul className="mt-4 divide-y divide-line border-y border-line text-sm">
              {person.bids.map((bid, index) => (
                <li key={`${bid.lotId}-${bid.at}-${index}`} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <Link to="/lots/$slug" params={{ slug: bid.slug }}>
                    {bid.title}
                  </Link>
                  <span className="tabular-nums">{usd(bid.amount)}</span>
                  <span className="text-muted">{phaseLabel(bid.phase)}</span>
                </li>
              ))}
              {person.bids.length === 0 ? <li className="py-3 text-muted">No bids yet.</li> : null}
            </ul>
          </>
        ) : null}
      </div>
    </Shell>
  );
}

import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Shell } from "@/components/shell";
import { AdminNav } from "@/components/admin-nav";
import { HouseAuthForm } from "@/components/house-auth";
import { Button, controlClass } from "@/components/ui";
import {
  archiveLot,
  closeLot,
  deleteLot,
  extendLot,
  getDeskPulse,
  getHouseLook,
  getMailStatus,
  listAdminLots,
  listAudit,
  listPeople,
  relistLot,
  runMailNow,
  setBillboard,
  setHouseTheme,
} from "@/lib/maison/api";
import { phaseLabel } from "@/lib/maison/catalog";
import { formatWhen, usd } from "@/lib/maison/format";
import type { AdminLot, AuditRow, PersonRow } from "@/lib/maison/types";
import { useHouseProfile } from "@/lib/maison/use-profile";
import { useLiveReload } from "@/lib/use-live";

type MailDesk = {
  transport: string;
  state: "active" | "disabled" | "connection_error";
  queued: number;
  failed: number;
  sent: number;
  lastError: string | null;
  counts: Record<string, number>;
};

type Pulse = {
  activeUsers: number;
  awaiting: number;
  live: number;
  ended: number;
  bids: number;
  failedMail: number;
  queuedMail: number;
};

const MAIL_STATE = {
  active: "Active",
  disabled: "Disabled",
  connection_error: "Connection error",
} as const;

export const Route = createFileRoute("/admin/")({
  component: AdminHome,
});

function AdminHome() {
  const { user, profile, isPending } = useHouseProfile();
  const [lots, setLots] = useState<AdminLot[]>([]);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [error, setError] = useState("");
  const [theme, setTheme] = useState("classic");
  const [view, setView] = useState<"active" | "ended" | "archived" | "all">("all");
  const [ended, setEnded] = useState<AdminLot[]>([]);
  const [mail, setMail] = useState<MailDesk | null>(null);
  const [pulse, setPulse] = useState<Pulse | null>(null);
  const [people, setPeople] = useState<PersonRow[]>([]);
  const isAdmin = profile?.role === "admin";

  const load = useCallback(() => {
    return Promise.all([
      listAdminLots({ data: view }),
      listAdminLots({ data: "ended" }),
      listAudit(),
      getMailStatus(),
      listPeople(),
      getDeskPulse(),
    ])
      .then(([nextLots, nextEnded, nextAudit, nextMail, nextPeople, nextPulse]) => {
        setLots(nextLots);
        setEnded(nextEnded);
        setAudit(nextAudit);
        setMail(nextMail);
        setPeople(nextPeople);
        setPulse(nextPulse);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Administrator access is required"));
  }, [view]);

  useEffect(() => {
    if (!isAdmin) return;
    void load();
    void getHouseLook().then((look) => setTheme(look.theme));
  }, [isAdmin, load]);
  useLiveReload(isAdmin, () => void load());

  if (isPending) return <Shell><p className="px-4 py-20 text-center text-sm">Checking access…</p></Shell>;
  if (!user || (profile && profile.role !== "admin")) {
    return (
      <Shell>
        <div className="mx-auto grid max-w-xl gap-6 px-4 py-16">
          <div>
            <p className="font-display tracking-widest text-gold-ink">House desk</p>
            <h1 className="mt-2 text-4xl font-medium">Administrator</h1>
            <p className="mt-3 text-sm text-muted">
              Sign in with the administrator account. Administrator access is granted only by the house bootstrap, never by registering.
            </p>
          </div>
          <HouseAuthForm redirectTo="/admin" />
        </div>
      </Shell>
    );
  }

  const waiting = people.filter((person) => person.accountStatus === "pending" && person.role !== "admin");
  const recent = audit.slice(0, 6);
  return (
    <Shell>
      <div className="mx-auto max-w-6xl px-4 py-12">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-display tracking-widest text-gold-ink" dir="ltr">
              House desk
            </p>
            <h1 className="mt-2 text-4xl font-medium">Administrator</h1>
          </div>
          <div className="flex gap-2">
            <Link to="/admin/catalog">
              <Button>Products</Button>
            </Link>
            <Link to="/admin/users">
              <Button tone="ghost">People</Button>
            </Link>
          </div>
        </div>
        <AdminNav />
        <section className="mt-8 border border-line bg-paper p-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-3xl font-medium">Account requests</h2>
              <p className="mt-2 max-w-2xl text-sm text-muted">This work has its own desk. The full list is there.</p>
            </div>
            <Link to="/admin/applications" className="min-h-11 underline">
              {waiting.length} waiting — open the desk
            </Link>
          </div>
        </section>
        <dl className="mt-8 grid grid-cols-2 gap-4 md:grid-cols-4">
          <Stat k="Active users" v={pulse ? String(pulse.activeUsers) : "…"} />
          <Stat k="Awaiting approval" v={pulse ? String(pulse.awaiting) : String(waiting.length)} />
          <Stat k="Live auctions" v={pulse ? String(pulse.live) : "…"} />
          <Stat k="Ended auctions" v={pulse ? String(pulse.ended) : "…"} />
          <Stat k="Bids placed" v={pulse ? String(pulse.bids) : "…"} />
          <Stat k="Emails queued" v={pulse ? String(pulse.queuedMail) : "…"} />
          <Stat k="Emails failed" v={pulse ? String(pulse.failedMail) : "…"} />
        </dl>
        <section className="mt-8 border border-line bg-paper p-4 text-sm">
          <h2 className="font-medium">Mail</h2>
          <p className="mt-2">
            Status: <strong>{mail ? MAIL_STATE[mail.state] : "…"}</strong>
            {mail ? ` · transport ${mail.transport}` : ""}
          </p>
          <p className="mt-1 text-muted">
            Queued: {mail?.queued ?? "…"} · Failed: {mail?.failed ?? "…"} · Sent: {mail?.sent ?? "…"}
          </p>
          {mail?.state === "disabled" ? (
            <p className="mt-2 text-sm text-wine">
              Automatic email is not sending because SMTP_USER and SMTP_APP_PASSWORD are not set on this server. Put the Gmail app password for goharon.team@gmail.com in the host environment only, not in the code.
            </p>
          ) : null}
          {mail?.state === "connection_error" ? (
            <p className="mt-2 text-sm text-wine">Connection error. {mail.lastError}</p>
          ) : null}
          {mail?.state === "active" && mail.queued > 0 ? (
            <p className="mt-2 text-sm">Letters are queued and leave on the next mail run.</p>
          ) : null}
          {mail?.state === "active" && mail.failed > 0 ? (
            <p className="mt-2 text-sm text-wine">
              {mail.failed} letter(s) failed. {mail.lastError ?? ""}
            </p>
          ) : null}
          <Button
            type="button"
            tone="ghost"
            className="mt-3"
            onClick={() => void runMailNow().then(() => load()).catch((err: unknown) => setError(String((err as Error).message)))}
          >
            Run the mail worker now
          </Button>
        </section>
        <section className="mt-8">
          <h2 className="font-display text-3xl font-medium">Recent desk activity</h2>
          <ul className="mt-4 divide-y divide-line border-y border-line text-sm">
            {recent.map((row) => (
              <li key={row.id} className="flex flex-wrap justify-between gap-3 py-3">
                <span>{row.action}</span>
                <span className="text-xs text-muted">{formatWhen(row.createdAt)}</span>
                <span className="text-muted">{row.detail}</span>
              </li>
            ))}
            {recent.length === 0 ? <li className="py-3 text-muted">No desk activity yet.</li> : null}
          </ul>
        </section>
        {error ? <p className="mt-6 text-sm text-wine">{error}</p> : null}
        <section className="mt-12">
          <h2 className="font-display text-3xl font-medium">Site look</h2>
          <p className="mt-2 max-w-xl text-sm text-muted">
            Classic is the default. Christmas adds falling snow across every page (it respects reduced-motion settings).
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {(
              [
                ["classic", "Classic"],
                ["christmas", "Christmas"],
                ["noir", "Noir"],
                ["festal", "Festal gold"],
              ] as const
            ).map(([value, label]) => (
              <Button
                key={value}
                type="button"
                tone={theme === value ? "ink" : "ghost"}
                onClick={() => {
                  void setHouseTheme({ data: value }).then((result) => {
                    if (!result.ok) setError(result.error);
                    else setTheme(result.data.theme);
                  });
                }}
              >
                {label}
              </Button>
            ))}
          </div>
        </section>
        <section className="mt-12">
          <h2 className="font-display text-3xl font-medium">Homepage billboards</h2>
          <p className="mt-2 max-w-2xl text-sm text-muted">
            Four boards, top to bottom. Assign a piece from its edit page. An empty slot stays blank.
          </p>
          <ol className="mt-6 grid gap-3">
            {[1, 2, 3, 4].map((slot) => {
              const lot = lots.find((item) => item.billboardSlot === slot && item.status === "published");
              return (
                <li key={slot} className="flex flex-wrap items-center justify-between gap-3 border border-line bg-paper px-4 py-3 text-sm">
                  <span>Billboard {slot}</span>
                  {lot ? (
                    <Link to="/admin/lots/$id" params={{ id: lot.id }} className="underline">
                      {lot.title}
                    </Link>
                  ) : (
                    <span className="text-muted">Empty</span>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
        <section className="mt-12">
          <h2 className="font-display text-3xl font-medium">Ended auctions</h2>
          <p className="mt-2 max-w-2xl text-sm text-muted">
            These sales have ended and left the live floor; their pages and bid history stay on record. An unsold lot that never
            received a bid can be extended. Any finished lot can be relisted as a new lot (new number and page). Archive hides a
            lot from the public; nothing is ever deleted.
          </p>
          <div className="mt-6 grid gap-4">
            {ended.map((lot) => (
              <EndedSale
                key={lot.id}
                lot={lot}
                onDone={() => void load()}
                onError={setError}
              />
            ))}
            {ended.length === 0 ? <p className="text-sm text-muted">No finished sales are waiting.</p> : null}
          </div>
        </section>
        <div className="mt-10 flex flex-wrap items-center gap-2" role="group" aria-label="Filter lots">
          {(["all", "active", "ended", "archived"] as const).map((value) => (
            <Button key={value} type="button" tone={view === value ? "ink" : "ghost"} onClick={() => setView(value)} aria-pressed={view === value}>
              {value === "all" ? "All lots" : value[0].toUpperCase() + value.slice(1)}
            </Button>
          ))}
        </div>
        <ul className="mt-4 grid gap-3 md:hidden">
          {lots.map((lot) => (
            <li key={lot.id} className="border border-line bg-paper p-4 text-sm">
              <p>{lot.title}</p>
              <p className="mt-1 text-xs text-muted" dir="ltr">
                {lot.lotNo} · {phaseLabel(lot.phase)}
                {lot.archived ? " · archived" : ""}
              </p>
              <p className="mt-2 tabular-nums">{usd(lot.currentBid ?? lot.startingPrice)}</p>
              <div className="mt-3 flex flex-wrap gap-3">
                <Link to="/admin/lots/$id" params={{ id: lot.id }} className="inline-flex min-h-11 items-center underline">
                  Edit
                </Link>
                {lot.status === "published" ? (
                  <button
                    type="button"
                    className="min-h-11 underline"
                    onClick={() =>
                      void setBillboard({ data: { id: lot.id, on: !lot.billboard } }).then((result) => {
                        if (!result.ok) setError(result.error);
                        else void load();
                      })
                    }
                  >
                    {lot.billboard ? "Remove billboard" : "Billboard"}
                  </button>
                ) : null}
                {lot.phase === "live" || lot.phase === "upcoming" ? (
                  <button type="button" className="min-h-11 underline" onClick={() => closeEarly(lot, setError, () => void load())}>
                    Close now
                  </button>
                ) : null}
                <button
                  type="button"
                  className="min-h-11 underline"
                  onClick={() => {
                    if (!window.confirm(lot.archived ? `Show ${lot.title} on the site again?` : `Hide ${lot.title} from the site?`)) return;
                    void archiveLot({ data: { id: lot.id, archived: !lot.archived } }).then((result) => {
                      if (!result.ok) setError(result.error);
                      else void load();
                    });
                  }}
                >
                  {lot.archived ? "Show on site" : "Hide"}
                </button>
                <button
                  type="button"
                  className="min-h-11 underline"
                  onClick={() => {
                    if (!window.confirm(`Delete ${lot.title}? Only a piece with no bids can be erased.`)) return;
                    void deleteLot({ data: lot.id }).then((result) => {
                      if (!result.ok) setError(result.error);
                      else void load();
                    });
                  }}
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
        <div className="mt-4 hidden overflow-x-auto border border-line md:block">
          <table className="w-full min-w-[40rem] text-sm">
            <thead className="bg-paper text-muted">
              <tr>
                <th className="px-3 py-3 text-left font-medium">Lot</th>
                <th className="px-3 py-3 text-left font-medium">Phase</th>
                <th className="px-3 py-3 text-left font-medium">Bid</th>
                <th className="px-3 py-3 text-left font-medium">Reserve</th>
                <th className="px-3 py-3 text-left font-medium" />
              </tr>
            </thead>
            <tbody>
              {lots.map((lot) => (
                <tr key={lot.id} className="border-t border-line">
                  <td className="px-3 py-3">
                    <p>{lot.title}</p>
                    <p className="text-xs text-muted" dir="ltr">
                      {lot.lotNo}
                    </p>
                  </td>
                  <td className="px-3 py-3">
                    {phaseLabel(lot.phase)}
                    {lot.archived ? " · archived" : ""}
                    {lot.relistedTo ? " · relisted" : ""}
                  </td>
                  <td className="px-3 py-3 tabular-nums">{usd(lot.currentBid ?? lot.startingPrice)}</td>
                  <td className="px-3 py-3 tabular-nums">{usd(lot.reservePrice)}</td>
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap gap-2">
                      <Link to="/admin/lots/$id" params={{ id: lot.id }} className="underline">
                        Edit
                      </Link>
                      {lot.status === "published" ? (
                        <button
                          type="button"
                          className="underline"
                          onClick={() =>
                            void setBillboard({ data: { id: lot.id, on: !lot.billboard } }).then((result) => {
                              if (!result.ok) setError(result.error);
                              else void load();
                            })
                          }
                        >
                          {lot.billboard ? "Remove billboard" : "Billboard"}
                        </button>
                      ) : null}
                      {lot.phase === "live" || lot.phase === "upcoming" ? (
                        <button type="button" className="underline" onClick={() => closeEarly(lot, setError, () => void load())}>
                          Close now
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="underline"
                        onClick={() => {
                          if (!window.confirm(lot.archived ? `Show ${lot.title} on the site again?` : `Hide ${lot.title} from the site?`)) return;
                          void archiveLot({ data: { id: lot.id, archived: !lot.archived } }).then((result) => {
                            if (!result.ok) setError(result.error);
                            else void load();
                          });
                        }}
                      >
                        {lot.archived ? "Show on site" : "Hide"}
                      </button>
                      <button
                        type="button"
                        className="underline"
                        onClick={() => {
                          if (!window.confirm(`Delete ${lot.title}? Only a piece with no bids can be erased.`)) return;
                          void deleteLot({ data: lot.id }).then((result) => {
                            if (!result.ok) setError(result.error);
                            else void load();
                          });
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <h2 className="mt-12 text-2xl font-medium">All activity</h2>
        <ul className="mt-4 divide-y divide-line border-y border-line text-sm">
          {audit.map((row) => (
            <li key={row.id} className="flex flex-wrap justify-between gap-3 py-3">
              <span>{row.action}</span>
              <span className="text-xs text-muted">{formatWhen(row.createdAt)}</span>
              <span className="text-muted">{row.detail}</span>
              <span className="text-muted" dir="ltr">
                {row.actorEmail}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </Shell>
  );
}

function closeEarly(lot: AdminLot, onError: (message: string) => void, onDone: () => void) {
  const warned =
    lot.bidCount > 0
      ? `Close ${lot.title} now? It has ${lot.bidCount} bid(s). The highest bid that meets the reserve wins.`
      : `Close ${lot.title} now?`;
  if (!window.confirm(warned)) return;
  const reason = window.prompt("Reason for closing early (at least 5 characters, kept in the audit log):");
  if (!reason || reason.trim().length < 5) {
    if (reason != null) onError("Give a reason of at least 5 characters. It is kept in the audit log.");
    return;
  }
  void closeLot({ data: { id: lot.id, reason: reason.trim() } }).then((result) => {
    if (!result.ok) onError(result.error);
    onDone();
  });
}

function EndedSale({
  lot,
  onDone,
  onError,
}: {
  lot: AdminLot;
  onDone: () => void;
  onError: (message: string) => void;
}) {
  const [amount, setAmount] = useState("24");
  const [unit, setUnit] = useState<"minutes" | "hours" | "days">("hours");
  const [busy, setBusy] = useState(false);
  const finalized = Boolean(lot.finalizedAt);
  const canExtend = finalized && lot.phase === "unsold" && lot.realBidCount === 0;
  const span = { id: lot.id, amount: Number(amount), unit };
  const cap = unit === "days" ? 90 : unit === "hours" ? 2160 : 90 * 24 * 60;
  const valid = Number.isInteger(span.amount) && span.amount >= 1 && span.amount <= cap;

  async function act(run: () => Promise<{ ok: boolean; error?: string }>) {
    setBusy(true);
    try {
      const result = await run();
      if (!result.ok) onError(result.error ?? "That did not work.");
      else onDone();
    } catch (err) {
      onError(err instanceof Error ? err.message : "That did not work.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="grid gap-4 border border-line bg-paper p-4">
      <div>
        <p className="text-[11px] uppercase tracking-[0.18em] text-wine">
          {finalized ? `Ended · ${lot.outcome ?? phaseLabel(lot.phase)}` : "Ended · result being confirmed"}
        </p>
        <p className="mt-1 font-display text-2xl">{lot.title}</p>
        <p className="mt-1 text-sm text-muted">
          {lot.lotNo} · {phaseLabel(lot.phase)} · {usd(lot.currentBid ?? lot.startingPrice)} · {lot.realBidCount} bid(s)
          {lot.highBidderEmail ? ` · ${lot.highBidderEmail}` : ""} · ended {formatWhen(lot.endsAt)}
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-xs text-muted">
          Duration
          <input
            className={`${controlClass} mt-1 w-24`}
            type="number"
            min={1}
            step={1}
            inputMode="numeric"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </label>
        <label className="text-xs text-muted">
          Unit
          <select className={`${controlClass} mt-1`} value={unit} onChange={(event) => setUnit(event.target.value as "minutes" | "hours" | "days")}>
            <option value="minutes">minutes</option>
            <option value="hours">hours</option>
            <option value="days">days</option>
          </select>
        </label>
        <Button
          type="button"
          disabled={busy || !valid || !canExtend}
          title={canExtend ? "" : "Only an unsold lot with no bids and no winner can be extended."}
          onClick={() => void act(() => extendLot({ data: span }))}
        >
          Extend {amount || "0"} {unit}
        </Button>
        <Button
          type="button"
          tone="gold"
          disabled={busy || !valid || !finalized}
          onClick={() => {
            if (!window.confirm(`Relist ${lot.title} as a NEW lot for ${amount} ${unit}? The current record and its bids stay unchanged.`)) return;
            void act(() => relistLot({ data: { ...span, startsAt: null } }));
          }}
        >
          Relist as new lot
        </Button>
        <Button
          type="button"
          tone="ghost"
          disabled={busy}
          onClick={() => {
            if (!window.confirm(`Hide ${lot.title} from the site? It stays in the archive until you show it again.`)) return;
            void act(() => archiveLot({ data: { id: lot.id, archived: true } }));
          }}
        >
          Hide from the site
        </Button>
      </div>
      {!canExtend && finalized ? (
        <p className="text-xs text-muted">Extend is not available: {lot.phase === "sold" ? "this lot has a winner" : "this lot received bids"}. Relist creates a fresh sale instead.</p>
      ) : null}
    </article>
  );
}

function Stat({ k, v }: { k: string; v: string }) {
  return (
    <div className="border border-line bg-paper p-4">
      <dt className="text-xs text-muted">{k}</dt>
      <dd className="mt-2 font-display text-3xl tabular-nums">{v}</dd>
    </div>
  );
}

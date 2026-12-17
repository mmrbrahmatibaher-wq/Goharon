import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { Shell } from "@/components/shell";
import { AdminNav } from "@/components/admin-nav";
import { controlClass } from "@/components/ui";
import { decideApplication, listPeople, setKyc, setSuspension } from "@/lib/maison/api";
import { faNum } from "@/lib/maison/format";
import { isPrincipalEmail } from "@/lib/maison/principal";
import type { PersonRow } from "@/lib/maison/types";
import { useHouseProfile } from "@/lib/maison/use-profile";
import { useLiveReload } from "@/lib/use-live";

export const Route = createFileRoute("/admin/users")({
  component: UsersRoute,
});

function UsersRoute() {
  const path = useRouterState({ select: (state) => state.location.pathname });
  if (/\/admin\/users\/[^/]+/.test(path)) return <Outlet />;
  return <UsersPage />;
}

const KYC = [
  { value: "none", label: "Not recorded" },
  { value: "pending", label: "Pending" },
  { value: "verified", label: "Verified" },
  { value: "rejected", label: "Rejected" },
];

function UsersPage() {
  const { user, profile, isPending } = useHouseProfile();
  const [people, setPeople] = useState<PersonRow[]>([]);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");

  function load() {
    return listPeople()
      .then(setPeople)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "The list could not be read"));
  }

  function suspend(person: PersonRow) {
    const verb = person.suspended ? "Restore" : "Suspend";
    if (!window.confirm(`${verb} ${person.email}?`)) return;
    const reason = window.prompt("Reason (at least 5 characters, kept in the audit log):");
    if (!reason || reason.trim().length < 5) {
      if (reason != null) setError("Give a reason of at least 5 characters. It is kept in the audit log.");
      return;
    }
    void setSuspension({ data: { id: person.id, suspended: !person.suspended, reason: reason.trim() } }).then((result) => {
      if (!result.ok) setError(result.error);
      else void load();
    });
  }

  function activate(person: PersonRow) {
    const reason = window.prompt("Reason for opening this account (at least 5 characters):");
    if (!reason || reason.trim().length < 5) return;
    void (async () => {
      if (person.accountStatus !== "approved") {
        const decided = await decideApplication({ data: { id: person.id, decision: "approved" } });
        if (!decided.ok) {
          setError(decided.error);
          return;
        }
      }
      if (person.suspended) {
        const restored = await setSuspension({ data: { id: person.id, suspended: false, reason: reason.trim() } });
        if (!restored.ok) {
          setError(restored.error);
          return;
        }
      }
      void load();
    })();
  }

  function deactivate(person: PersonRow) {
    if (!window.confirm(`Deactivate ${person.email}? They will be signed out.`)) return;
    const reason = window.prompt("Reason (at least 5 characters):");
    if (!reason || reason.trim().length < 5) return;
    void (async () => {
      const decided = await decideApplication({ data: { id: person.id, decision: "rejected" } });
      if (!decided.ok) {
        setError(decided.error);
        return;
      }
      if (!person.suspended) {
        const held = await setSuspension({ data: { id: person.id, suspended: true, reason: reason.trim() } });
        if (!held.ok) setError(held.error);
      }
      void load();
    })();
  }

  useEffect(() => {
    if (profile?.role === "admin") void load();
  }, [profile?.role]);
  useLiveReload(profile?.role === "admin", () => void load());

  if (isPending) return <Shell><p className="px-4 py-20 text-center">Checking access…</p></Shell>;
  if (!user) return <RedirectToSignIn />;
  if (profile && profile.role !== "admin") {
    return (
      <Shell>
        <p className="px-4 py-20 text-center">Only an administrator can see people.</p>
      </Shell>
    );
  }

  const needle = q.trim().toLowerCase();
  const shown = needle
    ? people.filter((person) =>
        `${person.name} ${person.email} ${person.phone ?? ""} ${person.firstName ?? ""} ${person.lastName ?? ""}`
          .toLowerCase()
          .includes(needle),
      )
    : people;

  return (
    <Shell>
      <div className="mx-auto max-w-6xl px-4 py-12">
        <Link to="/admin" className="text-sm text-muted">
          Back to the desk
        </Link>
        <h1 className="mt-3 text-4xl font-medium">Accounts</h1>
        <AdminNav />
        <p className="mt-3 text-sm text-muted">
          Accepted {people.filter((person) => person.accountStatus === "approved" && !person.suspended).length}
          {" · "}
          Requested {people.filter((person) => person.accountStatus === "pending").length}
          {" · "}
          Suspended or off {people.filter((person) => person.suspended || person.accountStatus === "rejected").length}
        </p>
        <p className="mt-3 text-sm text-muted">Open a name to see the details, the card, and the auctions they won.</p>
        <input
          className={`${controlClass} mt-6 max-w-md`}
          value={q}
          onChange={(event) => setQ(event.target.value)}
          placeholder="Search name, email or phone"
          aria-label="Search accounts"
        />
        {error ? <p className="mt-4 text-sm text-wine">{error}</p> : null}
        <ul className="mt-8 grid gap-3 md:hidden">
          {shown.map((person) => (
            <li key={person.id} className="border border-line bg-paper p-4 text-sm">
              <Link to="/admin/users/$id" params={{ id: person.id }} className="underline">
                {person.name || "Unnamed"}
              </Link>
              <p className="mt-1 text-xs text-muted">{person.email}</p>
              <p className="mt-2 text-xs text-muted">
                {[person.phone, person.occupation].filter(Boolean).join(" · ") || "—"}
              </p>
              <p className="mt-2">
                {person.accountStatus === "pending"
                  ? "Awaiting review"
                  : person.accountStatus === "rejected"
                    ? "Rejected"
                    : "Open"}
                {person.role === "admin" ? " · Administrator" : ""}
              </p>
              <Link to="/admin/users/$id" params={{ id: person.id }} className="mt-3 inline-flex min-h-11 items-center underline">
                Review
              </Link>
              {person.role === "admin" || isPrincipalEmail(person.email) ? null : (
                <span className="mt-3 flex flex-wrap gap-3">
                  <button type="button" className="min-h-11 underline" onClick={() => activate(person)}>Activate</button>
                  <button type="button" className="min-h-11 underline" onClick={() => suspend(person)}>{person.suspended ? "Restore" : "Suspend"}</button>
                  <button type="button" className="min-h-11 underline" onClick={() => deactivate(person)}>Deactivate</button>
                </span>
              )}
            </li>
          ))}
        </ul>
        <div className="mt-8 hidden overflow-x-auto border border-line md:block">
          <table className="w-full min-w-[72rem] text-sm">
            <thead className="bg-paper text-muted">
              <tr>
                <th className="px-3 py-3 text-left font-medium">Name</th>
                <th className="px-3 py-3 text-left font-medium">Phone</th>
                <th className="px-3 py-3 text-left font-medium">Occupation</th>
                <th className="px-3 py-3 text-left font-medium">Income</th>
                <th className="px-3 py-3 text-left font-medium">Role</th>
                <th className="px-3 py-3 text-left font-medium">Bids</th>
                <th className="px-3 py-3 text-left font-medium">Wins</th>
                <th className="px-3 py-3 text-left font-medium">Account</th>
                <th className="px-3 py-3 text-left font-medium">Verification</th>
                <th className="px-3 py-3 text-left font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((person) => (
                <tr key={person.id} className="border-t border-line">
                  <td className="px-3 py-3">
                    <Link to="/admin/users/$id" params={{ id: person.id }} className="underline">
                      {person.name || "Unnamed"}
                    </Link>
                    <p className="text-xs text-muted">{person.email}</p>
                    {person.phone ? <p className="text-xs text-muted">{person.phone}</p> : null}
                  </td>
                  <td className="px-3 py-3">{person.phone ?? "—"}</td>
                  <td className="px-3 py-3">{person.occupation ?? "—"}</td>
                  <td className="px-3 py-3 tabular-nums">{person.monthlyIncome ? `$${person.monthlyIncome}` : "—"}</td>
                  <td className="px-3 py-3">{person.role === "admin" ? "Administrator" : "Member"}</td>
                  <td className="px-3 py-3 tabular-nums">{faNum(person.bidCount)}</td>
                  <td className="px-3 py-3 tabular-nums">{faNum(person.winCount)}</td>
                  <td className="px-3 py-3">
                    {person.accountStatus === "pending"
                      ? "Awaiting review"
                      : person.accountStatus === "rejected"
                        ? "Rejected"
                        : "Open"}
                  </td>
                  <td className="px-3 py-3">
                    {isPrincipalEmail(person.email) ? (
                      <span className="text-muted">Always active</span>
                    ) : (
                    <select aria-label={`Verification status for ${person.name || person.email}`}
                      className={controlClass}
                      value={person.kyc}
                      onChange={(event) => {
                        const kyc = event.target.value;
                        if (!window.confirm(`Change verification for ${person.email} to ${kyc}?`)) return;
                        const reason = window.prompt("Reason (at least 5 characters, kept in the audit log):");
                        if (!reason || reason.trim().length < 5) {
                          if (reason != null) setError("Give a reason of at least 5 characters. It is kept in the audit log.");
                          return;
                        }
                        void setKyc({ data: { id: person.id, kyc: kyc as "none" | "pending" | "verified" | "rejected", reason: reason.trim() } }).then((result) => {
                          if (!result.ok) setError(result.error);
                          else void load();
                        });
                      }}
                    >
                      {KYC.map((item) => (
                        <option key={item.value} value={item.value}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    {person.role === "admin" || isPrincipalEmail(person.email) ? (
                      <span className="text-muted">Always active</span>
                    ) : (
                      <span className="flex flex-wrap gap-3">
                        <button type="button" className="min-h-11 underline" onClick={() => activate(person)}>Activate</button>
                        <button type="button" className="min-h-11 underline" onClick={() => suspend(person)}>
                          {person.suspended ? "Restore" : "Suspend"}
                        </button>
                        <button type="button" className="min-h-11 underline" onClick={() => deactivate(person)}>Deactivate</button>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Shell>
  );
}

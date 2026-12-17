import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { AdminNav } from "@/components/admin-nav";
import { Shell } from "@/components/shell";
import { listPeople } from "@/lib/maison/api";
import type { PersonRow } from "@/lib/maison/types";
import { useHouseProfile } from "@/lib/maison/use-profile";
import { useLiveReload } from "@/lib/use-live";

export const Route = createFileRoute("/admin/applications")({
  component: ApplicationsPage,
});

function ApplicationsPage() {
  const { user, profile, isPending } = useHouseProfile();
  const [people, setPeople] = useState<PersonRow[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    if (profile?.role !== "admin") return;
    void listPeople()
      .then(setPeople)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "The list could not be read"));
  }, [profile?.role]);
  useLiveReload(profile?.role === "admin", () => {
    void listPeople()
      .then(setPeople)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "The list could not be read"));
  });

  if (isPending) return <Shell><p className="px-4 py-20 text-center">Checking access…</p></Shell>;
  if (!user) return <RedirectToSignIn />;
  if (profile && profile.role !== "admin") {
    return <Shell><p className="px-4 py-20 text-center">Only the house desk can review accounts.</p></Shell>;
  }

  const waiting = people.filter((person) => person.accountStatus === "pending" && person.role !== "admin");
  const rejected = people.filter((person) => person.accountStatus === "rejected");

  return (
    <Shell>
      <div className="mx-auto max-w-3xl px-4 py-12">
        <p className="font-display tracking-widest text-gold-ink" dir="ltr">House desk</p>
        <h1 className="mt-2 text-4xl font-medium">Account requests</h1>
        <AdminNav />
        <p className="mt-6 text-sm text-muted">
          This desk is separate from the catalogue. Open a name, read the details, then approve or reject the account.
        </p>
        {error ? <p className="mt-4 text-sm text-wine">{error}</p> : null}
        <ul className="mt-8 divide-y divide-line border-y border-line text-sm">
          {waiting.map((person) => (
            <li key={person.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <Link to="/admin/users/$id" params={{ id: person.id }} className="underline">
                  {person.name || "Unnamed"}
                </Link>
                <p className="text-xs text-muted">{person.email}</p>
              </div>
              <p className="text-xs text-muted">{[person.phone, person.country].filter(Boolean).join(" · ") || "Details on the file"}</p>
              <Link to="/admin/users/$id" params={{ id: person.id }} className="inline-flex min-h-11 items-center underline">
                Review
              </Link>
            </li>
          ))}
          {waiting.length === 0 ? <li className="py-3 text-muted">No one is waiting for an account.</li> : null}
        </ul>
        {rejected.length ? (
          <>
            <h2 className="mt-12 text-2xl font-medium">Rejected</h2>
            <ul className="mt-4 divide-y divide-line border-y border-line text-sm">
              {rejected.map((person) => (
                <li key={person.id} className="flex items-center justify-between gap-3 py-3">
                  <Link to="/admin/users/$id" params={{ id: person.id }} className="underline">
                    {person.name || person.email}
                  </Link>
                  <span className="text-xs text-muted">Rejected</span>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
    </Shell>
  );
}

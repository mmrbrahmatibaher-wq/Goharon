import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { LotForm } from "@/components/lot-form";
import { Shell } from "@/components/shell";
import { getAdminLot } from "@/lib/maison/api";
import type { AdminLot } from "@/lib/maison/types";
import { useHouseProfile } from "@/lib/maison/use-profile";

export const Route = createFileRoute("/admin/lots/$id")({
  component: EditLotPage,
});

function EditLotPage() {
  const { id } = Route.useParams();
  const { user, profile, isPending } = useHouseProfile();
  const [lot, setLot] = useState<AdminLot | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (profile?.role !== "admin") return;
    let cancel = false;
    getAdminLot({ data: id })
      .then((next) => {
        if (!cancel) setLot(next);
      })
      .catch((err: unknown) => {
        if (!cancel) setError(err instanceof Error ? err.message : "The lot could not be read");
      });
    return () => {
      cancel = true;
    };
  }, [id, profile?.role]);

  if (isPending) return <Shell><p className="px-4 py-20 text-center">Checking access…</p></Shell>;
  if (!user) return <RedirectToSignIn />;
  if (profile && profile.role !== "admin") {
    return (
      <Shell>
        <p className="px-4 py-20 text-center">Only an administrator can open this form.</p>
      </Shell>
    );
  }

  return (
    <Shell>
      <div className="mx-auto max-w-3xl px-4 py-12">
        <Link to="/admin" className="text-sm text-muted">
          Back to the desk
        </Link>
        <h1 className="mt-3 text-4xl font-medium">Edit lot</h1>
        {lot?.bidCount ? (
          <p className="mt-3 text-sm text-wine">This lot already has bids. Opening price, increment, and start time are locked.</p>
        ) : null}
        {error ? <p className="mt-4 text-sm text-wine">{error}</p> : null}
        <div className="mt-8">{lot ? <LotForm key={lot.id} lot={lot} /> : <p className="text-sm text-muted">Reading the file…</p>}</div>
      </div>
    </Shell>
  );
}

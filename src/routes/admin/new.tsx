import { createFileRoute, Link } from "@tanstack/react-router";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { LotForm } from "@/components/lot-form";
import { Shell } from "@/components/shell";
import { useHouseProfile } from "@/lib/maison/use-profile";

export const Route = createFileRoute("/admin/new")({
  component: NewLotPage,
});

function NewLotPage() {
  const { user, profile, isPending } = useHouseProfile();
  if (isPending) return <Shell><p className="px-4 py-20 text-center">Checking access…</p></Shell>;
  if (!user) return <RedirectToSignIn />;
  if (profile?.role !== "admin") {
    return (
      <Shell>
        <p className="px-4 py-20 text-center">Only an administrator can add a lot.</p>
      </Shell>
    );
  }
  return (
    <Shell>
      <div className="mx-auto max-w-3xl px-4 py-12">
        <Link to="/admin/catalog" className="text-sm text-muted">
          Back to products
        </Link>
        <h1 className="mt-3 text-4xl font-medium">New lot</h1>
        <p className="mt-3 text-sm text-muted">
          Add the photographs, a film, a YouTube link, and an optional .glb model here. Set the auction window and the starting price before you publish.
        </p>
        <div className="mt-8">
          <LotForm />
        </div>
      </div>
    </Shell>
  );
}

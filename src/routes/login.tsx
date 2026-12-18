import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { Shell } from "@/components/shell";
import { HouseAuthForm } from "@/components/house-auth";
import { warmHouse } from "@/lib/maison/api";
import { safeRedirect } from "@/lib/maison/search";
import { useHouseProfile } from "@/lib/maison/use-profile";

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): { redirect: string; mode: "in" | "up"; phone?: "face" | "document" } => {
    const phone = search.phone === "face" || search.phone === "document" ? search.phone : undefined;
    return {
      redirect: safeRedirect(search.redirect),
      mode: search.mode === "up" ? "up" : "in",
      ...(phone ? { phone } : {}),
    };
  },
  component: LoginPage,
});

function LoginPage() {
  const search = Route.useSearch();
  const { user, profile, isPending } = useHouseProfile();

  useEffect(() => {
    void warmHouse().catch(() => undefined);
  }, []);

  return (
    <Shell>
      <div className="mx-auto max-w-3xl px-4 py-16">
        {!isPending && user ? (
          <p className="mb-8 text-center text-sm text-neutral-500">
            This window is currently {profile?.email ?? user.primaryEmail ?? "another account"}.
            {profile?.role === "admin" ? " Desk access is on." : " Signing in below replaces it."}
          </p>
        ) : null}
        <HouseAuthForm
          initialMode={search.mode}
          initialPhone={search.phone ?? ""}
          redirectTo={search.redirect === "/login" ? "/" : search.redirect}
        />
      </div>
    </Shell>
  );
}

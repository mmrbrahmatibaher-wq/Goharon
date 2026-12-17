import { useEffect, useState } from "react";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { getMyProfile } from "@/lib/maison/api";
import type { MyProfile } from "@/lib/maison/types";

export function useHouseProfile() {
  const { user, isPending } = useCurrentUserState();
  const [profile, setProfile] = useState<MyProfile | null>(null);
  const [ready, setReady] = useState(false);
  const userId = user?.id;

  useEffect(() => {
    if (isPending) return;
    if (!userId) {
      setProfile(null);
      setReady(true);
      return;
    }
    let cancel = false;
    setReady(false);
    getMyProfile()
      .then((next) => {
        if (!cancel) setProfile(next);
      })
      .catch(() => {
        if (!cancel) setProfile(null);
      })
      .finally(() => {
        if (!cancel) setReady(true);
      });
    return () => {
      cancel = true;
    };
  }, [isPending, userId]);

  return {
    user,
    profile,
    isPending: isPending || Boolean(userId && !ready),
  };
}

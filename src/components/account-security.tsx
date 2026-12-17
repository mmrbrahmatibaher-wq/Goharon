import { useState } from "react";
import { Button, Field, controlClass } from "@/components/ui";
import { authClient } from "@/lib/auth/client";

/**
 * Account security (linked from every sign-in notice): change the password,
 * which also signs out every other session, or sign out other sessions only.
 */
export function AccountSecurity() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function changePassword(event: React.FormEvent) {
    event.preventDefault();
    if (next.length < 8) {
      setMessage("The new password needs at least 8 characters.");
      return;
    }
    setPending(true);
    setMessage(null);
    const res = await authClient.changePassword({
      currentPassword: current,
      newPassword: next,
      revokeOtherSessions: true,
    });
    setPending(false);
    if (res.error) {
      setMessage(
        res.error.status === 429
          ? "Too many attempts. Wait a few minutes and try again."
          : "The password was not changed. Check the current password.",
      );
      return;
    }
    setCurrent("");
    setNext("");
    setMessage("Password changed. Every other session has been signed out.");
  }

  async function signOutOthers() {
    setPending(true);
    setMessage(null);
    const res = await authClient.revokeOtherSessions();
    setPending(false);
    setMessage(
      res.error
        ? "Could not sign out other sessions. Try again."
        : "Every other session has been signed out.",
    );
  }

  return (
    <section className="mt-10" id="security">
      <h2 className="text-2xl font-medium">Account security</h2>
      <p className="mt-2 text-sm text-muted">
        We email you after every new sign-in. If one was not you, change your password here — that
        also signs out every other session.
      </p>
      <form className="mt-4 grid max-w-md gap-4" onSubmit={changePassword}>
        <Field label="Current password">
          <input
            className={controlClass}
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            required
          />
        </Field>
        <Field label="New password" hint="At least 8 characters.">
          <input
            className={controlClass}
            type="password"
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
            required
          />
        </Field>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={pending}>
            Change password
          </Button>
          <Button
            type="button"
            tone="ghost"
            disabled={pending}
            onClick={() => void signOutOthers()}
          >
            Sign out other sessions
          </Button>
        </div>
        {message ? (
          <p className="text-sm" role="status">
            {message}
          </p>
        ) : null}
      </form>
    </section>
  );
}

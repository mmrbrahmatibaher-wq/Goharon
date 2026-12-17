/**
 * Sign-in notice trigger. Called ONLY from the Better Auth
 * `session.create.after` database hook, i.e. once for every new authenticated
 * session (sign-in, sign-up auto sign-in, social sign-in). Session refreshes
 * and token refreshes UPDATE the existing session row and never reach this
 * hook; page views and GETs never enqueue mail. Dedupe key: signin-<sessionId>,
 * unique in the outbox, so a retried hook cannot send twice.
 */
import type { Sql } from "@/lib/db";
import { getSql } from "@/lib/db";
import { canonicalOrigin } from "./origin.server";
import { enqueueLetter } from "./mail/outbox.server";
import { describeDevice, signInLetter } from "./mail/templates";

export type NewSession = {
  id: string;
  userId: string;
  userAgent?: string | null;
  createdAt?: Date | string | null;
};

export async function queueSignIn(sql: Sql, session: NewSession): Promise<boolean> {
  if (!session.id || !session.userId) return false;
  const rows = await sql.query<{
    email: string | null;
    name: string | null;
    first_name: string | null;
    role: string | null;
    verified: boolean | null;
    account_status: string | null;
  }>(
    `select u.email, u.name, u."emailVerified" as verified, p.first_name, p.role, p.account_status
       from "user" u left join profiles p on p.user_id = u.id where u.id = $1`,
    [session.userId],
  );
  const user = rows[0];
  if (!user?.email) return false;
  const role = user.role === "admin" ? "admin" : "member";
  if (role !== "admin" && user.account_status && user.account_status !== "approved") return false;
  // A new account gets a confirmation link, not the welcome, until the mailbox is proven.
  if (role !== "admin" && !user.verified) return false;
  const at = session.createdAt ? new Date(session.createdAt) : null;
  const origin = canonicalOrigin();
  const letter = signInLetter({
    firstName: user.first_name || (user.name ?? "").split(" ")[0] || "",
    email: user.email,
    role,
    origin,
    signedInAt: at && !Number.isNaN(at.getTime()) ? at : null,
    deviceSummary: describeDevice(session.userAgent),
  });
  return enqueueLetter(sql, {
    dedupeKey: `signin-${session.id}`,
    kind: "signin",
    userId: session.userId,
    to: user.email,
    letter,
    link: role === "admin" ? `${origin}/admin` : `${origin}/account`,
  });
}

export async function onSessionCreated(session: NewSession): Promise<void> {
  const sql = await getSql();
  const queued = await queueSignIn(sql, session);
  if (!queued) return;
  // Same request as the sign-up / sign-in, so the letter is not waiting on a cron tick.
  try {
    const { runMailWorker } = await import("./mail/outbox.server");
    await runMailWorker({ limit: 5 });
  } catch (err) {
    console.error(
      JSON.stringify({
        level: "error",
        event: "signin_mail.flush_failed",
        message: err instanceof Error ? err.message : "flush failed",
      }),
    );
  }
}

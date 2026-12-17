/**
 * One-time email confirmation. The mailbox link carries a random token; the
 * database stores only its SHA-256 hash. A link expires in 24 hours, works
 * once, and a fresh one cannot be sent more than once every two minutes.
 * Welcome mail is queued only after the link is used.
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { getSql, type Sql } from "@/lib/db";
import { canonicalOrigin } from "./origin.server";
import { enqueueLetter } from "./mail/outbox.server";
import { signInLetter, verifyLetter } from "./mail/templates";

const TTL_HOURS = 24;
const RESEND_SECONDS = 120;

export type VerifyResult = { ok: true } | { ok: false; error: string };

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

async function flush(): Promise<void> {
  try {
    const { runMailWorker } = await import("./mail/outbox.server");
    await runMailWorker({ limit: 5 });
  } catch (err) {
    console.error(
      JSON.stringify({
        level: "error",
        event: "verify_mail.flush_failed",
        message: err instanceof Error ? err.message : "flush failed",
      }),
    );
  }
}

/** Queue a confirmation link. Returns false when the address is already confirmed or the cooldown is open. */
export async function sendVerification(userId: string, email: string, name: string): Promise<VerifyResult> {
  const sql = await getSql();
  const existing = await sql.query<{ verified: boolean; latest: Date | string | null }>(
    `select u."emailVerified" as verified,
            (select max(created_at) from email_verifications v where v.user_id = u.id) as latest
       from "user" u where u.id = $1`,
    [userId],
  );
  const row = existing[0];
  if (!row) return { ok: false, error: "Account not found." };
  if (row.verified) return { ok: false, error: "This email is already confirmed." };
  if (row.latest) {
    const age = Date.now() - new Date(row.latest).getTime();
    if (age < RESEND_SECONDS * 1000) {
      return { ok: false, error: "Wait two minutes before sending another confirmation email." };
    }
  }
  const token = randomBytes(32).toString("base64url");
  const origin = canonicalOrigin();
  const link = `${origin}/verify-email?token=${encodeURIComponent(token)}`;
  await sql.query(
    `insert into email_verifications (id, user_id, token_hash, expires_at)
     values ($1, $2, $3, now() + ($4::int * interval '1 hour'))`,
    [randomUUID(), userId, hashToken(token), TTL_HOURS],
  );
  const letter = verifyLetter({
    firstName: name.split(" ")[0] || "",
    origin,
    link,
    hours: TTL_HOURS,
  });
  await enqueueLetter(sql, {
    dedupeKey: `verify-${randomUUID()}`,
    kind: "verify",
    userId,
    to: email,
    letter,
    link,
  });
  await flush();
  return { ok: true };
}

export async function resendForUser(userId: string): Promise<VerifyResult> {
  const sql = await getSql();
  const rows = await sql.query<{ email: string | null; name: string | null }>(
    `select email, name from "user" where id = $1`,
    [userId],
  );
  const user = rows[0];
  if (!user?.email) return { ok: false, error: "Account not found." };
  return sendVerification(userId, user.email, user.name ?? "");
}

/** Used right after sign-up, when only the address is known. */
export async function sendVerificationForEmail(email: string): Promise<VerifyResult> {
  const sql = await getSql();
  const rows = await sql.query<{ id: string; email: string; name: string | null }>(
    `select id, email, name from "user" where lower(email) = $1 limit 1`,
    [email.trim().toLowerCase()],
  );
  const user = rows[0];
  if (!user?.email) return { ok: false, error: "Account not found." };
  return sendVerification(user.id, user.email, user.name ?? "");
}

export async function confirmEmailToken(token: string): Promise<VerifyResult> {
  const raw = token.trim();
  if (raw.length < 20 || raw.length > 200) return { ok: false, error: "This link is not valid." };
  const sql = await getSql();
  const hash = hashToken(raw);
  const spent = await sql.query<{ user_id: string; email: string; name: string | null }>(
    `with hit as (
       update email_verifications
          set used_at = now()
        where token_hash = $1 and used_at is null and expires_at > now()
        returning user_id
     )
     update "user" u
        set "emailVerified" = true, "updatedAt" = now()
       from hit
      where u.id = hit.user_id
      returning u.id as user_id, u.email, u.name`,
    [hash],
  );
  const user = spent[0];
  if (!user) {
    const prior = await sql.query<{ used_at: Date | null; expires_at: Date }>(
      `select used_at, expires_at from email_verifications where token_hash = $1`,
      [hash],
    );
    const row = prior[0];
    if (!row) return { ok: false, error: "This link is not valid." };
    if (row.used_at) return { ok: false, error: "This link was already used." };
    return { ok: false, error: "This link has expired. Send a new one from your account." };
  }
  await queueWelcome(sql, user.user_id, user.email, user.name ?? "");
  await flush();
  return { ok: true };
}

async function queueWelcome(sql: Sql, userId: string, email: string, name: string): Promise<void> {
  const origin = canonicalOrigin();
  const letter = signInLetter({
    firstName: name.split(" ")[0] || "",
    email,
    role: "member",
    origin,
    signedInAt: new Date(),
  });
  await enqueueLetter(sql, {
    dedupeKey: `welcome-${userId}`,
    kind: "welcome",
    userId,
    to: email,
    letter,
    link: `${origin}/account`,
  });
}

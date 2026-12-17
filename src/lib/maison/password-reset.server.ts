/**
 * Forgotten password. A six-digit code is mailed and kept for 15 minutes.
 * The database stores only the SHA-256 of the code. Five wrong tries retire it.
 * The Apps Script allow-list has no separate reset kind, so the letter is
 * filed as verify. The reader still sees a password code.
 */
import { createHash, randomInt, randomUUID } from "node:crypto";
import { getSql } from "@/lib/db";
import { canonicalOrigin } from "./origin.server";
import { enqueueLetter } from "./mail/outbox.server";
import { resetCodeLetter } from "./mail/templates";

const MINUTES = 15;
const RESEND_SECONDS = 60;
const MAX_TRIES = 5;

export type ResetResult = { ok: true } | { ok: false; error: string };

function hashCode(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}

function validEmail(value: string): boolean {
  return /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,24}$/.test(value) && value.length <= 254;
}

async function flush(): Promise<void> {
  try {
    const { runMailWorker } = await import("./mail/outbox.server");
    await runMailWorker({ limit: 5 });
  } catch (err) {
    console.error(
      JSON.stringify({
        level: "error",
        event: "reset_mail.flush_failed",
        message: err instanceof Error ? err.message : "flush failed",
      }),
    );
  }
}

/** Always succeeds for an unknown address, so the form cannot be used to discover accounts. */
export async function requestResetCode(email: string): Promise<ResetResult> {
  const normalized = email.trim().toLowerCase();
  if (!validEmail(normalized)) return { ok: false, error: "Enter the email address on the account." };
  const sql = await getSql();
  const users = await sql.query<{ id: string; name: string | null }>(
    `select id, name from "user" where lower(email) = $1 limit 1`,
    [normalized],
  );
  const user = users[0];
  if (!user) return { ok: true };
  const recent = await sql.query<{ latest: Date | string | null }>(
    `select max(created_at) as latest from password_resets where user_id = $1`,
    [user.id],
  );
  const latest = recent[0]?.latest;
  if (latest && Date.now() - new Date(latest).getTime() < RESEND_SECONDS * 1000) {
    return { ok: false, error: "Wait a minute before sending another code." };
  }
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await sql.query(
    `update password_resets set used_at = now() where user_id = $1 and used_at is null`,
    [user.id],
  );
  await sql.query(
    `insert into password_resets (id, user_id, code_hash, expires_at)
     values ($1, $2, $3, now() + ($4::int * interval '1 minute'))`,
    [randomUUID(), user.id, hashCode(code), MINUTES],
  );
  let origin = "https://goharon.grok.me";
  try {
    origin = canonicalOrigin();
  } catch {
    origin = "https://goharon.grok.me";
  }
  await enqueueLetter(sql, {
    dedupeKey: `reset-${randomUUID()}`,
    kind: "verify",
    userId: user.id,
    to: normalized,
    letter: resetCodeLetter({
      firstName: (user.name ?? "").split(" ")[0] || "",
      email: normalized,
      origin,
      code,
      minutes: MINUTES,
    }),
    link: `${origin}/forgot`,
  });
  await flush();
  return { ok: true };
}

export async function checkResetCode(email: string, code: string): Promise<ResetResult> {
  const normalized = email.trim().toLowerCase();
  const digits = code.trim();
  if (!validEmail(normalized) || !/^\d{6}$/.test(digits)) {
    return { ok: false, error: "Enter the 6-digit code from the email." };
  }
  const sql = await getSql();
  const users = await sql.query<{ id: string }>(
    `select id from "user" where lower(email) = $1 limit 1`,
    [normalized],
  );
  const user = users[0];
  if (!user) return { ok: false, error: "That code is wrong or it has expired. A code works for 15 minutes." };
  const rows = await sql.query<{ id: string; code_hash: string; attempts: number }>(
    `select id, code_hash, attempts from password_resets
      where user_id = $1 and used_at is null and expires_at > now()
      order by created_at desc limit 1`,
    [user.id],
  );
  const row = rows[0];
  if (!row || row.attempts >= MAX_TRIES) {
    return { ok: false, error: "That code is wrong or it has expired. A code works for 15 minutes." };
  }
  if (row.code_hash !== hashCode(digits)) {
    const next = row.attempts + 1;
    await sql.query(
      `update password_resets set attempts = $2, used_at = case when $2 >= $3 then now() else used_at end where id = $1`,
      [row.id, next, MAX_TRIES],
    );
    return {
      ok: false,
      error: next >= MAX_TRIES ? "Too many tries. Send a new code." : "That code is wrong or it has expired. A code works for 15 minutes.",
    };
  }
  return { ok: true };
}

export async function resetPasswordWithCode(email: string, code: string, password: string): Promise<ResetResult> {
  const normalized = email.trim().toLowerCase();
  const digits = code.trim();
  if (!validEmail(normalized)) return { ok: false, error: "Enter the email address on the account." };
  if (!/^\d{6}$/.test(digits)) return { ok: false, error: "Enter the 6-digit code from the email." };
  if (password.length < 8 || password.length > 200) {
    return { ok: false, error: "The new password needs at least 8 characters." };
  }
  const sql = await getSql();
  const users = await sql.query<{ id: string }>(
    `select id from "user" where lower(email) = $1 limit 1`,
    [normalized],
  );
  const user = users[0];
  if (!user) return { ok: false, error: "That code is wrong or it has expired. A code works for 15 minutes." };
  const rows = await sql.query<{ id: string; code_hash: string; attempts: number }>(
    `select id, code_hash, attempts from password_resets
      where user_id = $1 and used_at is null and expires_at > now()
      order by created_at desc limit 1`,
    [user.id],
  );
  const row = rows[0];
  if (!row || row.attempts >= MAX_TRIES) {
    return { ok: false, error: "That code is wrong or it has expired. A code works for 15 minutes." };
  }
  if (row.code_hash !== hashCode(digits)) {
    const next = row.attempts + 1;
    await sql.query(
      `update password_resets set attempts = $2, used_at = case when $2 >= $3 then now() else used_at end where id = $1`,
      [row.id, next, MAX_TRIES],
    );
    return {
      ok: false,
      error: next >= MAX_TRIES ? "Too many tries. Send a new code." : "That code is wrong or it has expired. A code works for 15 minutes.",
    };
  }
  const spent = await sql.query<{ id: string }>(
    `update password_resets set used_at = now() where id = $1 and used_at is null and expires_at > now() returning id`,
    [row.id],
  );
  if (!spent[0]) return { ok: false, error: "That code is wrong or it has expired. A code works for 15 minutes." };
  const { hashPassword } = await import("better-auth/crypto");
  const passwordHash = await hashPassword(password);
  const updated = await sql.query<{ id: string }>(
    `update "account" set password = $2, "updatedAt" = now()
      where "userId" = $1 and "providerId" = 'credential'
      returning id`,
    [user.id, passwordHash],
  );
  if (!updated[0]) {
    await sql.query(
      `insert into "account" (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
       values ($1, $2, 'credential', $2, $3, now(), now())`,
      [randomUUID(), user.id, passwordHash],
    );
  }
  await sql.query(`delete from "session" where "userId" = $1`, [user.id]);
  return { ok: true };
}
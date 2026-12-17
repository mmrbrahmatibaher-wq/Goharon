/**
 * Server-only house bootstrap.
 *
 * The published checkout has one desk account, created once if it is missing.
 * The password is the house password for this repository, unless the host sets
 * ADMIN_BOOTSTRAP_PASSWORD (14 characters or more). An existing password is
 * never replaced. Public sign-up cannot produce an administrator.
 *
 * ADMIN_EMAIL is not used to invent extra administrators.
 */
import { getSql, type Sql } from "@/lib/db";
import { WITH_COLLECTION } from "@/lib/maison/edition";

export function adminEmail(): string | null {
  const value = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  return value && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value) ? value : null;
}

const CATALOG_REV = "hj-2026-12-17-nofilm";
const HOUSE_EMAIL = "goharon.team@gmail.com";
const HOUSE_PASSWORD = "goharon.team.2026";
const flag = globalThis as { __goharonHouse__?: Promise<void>; __goharonCatalogRev__?: string };

export function ensureHouse(): Promise<void> {
  if (flag.__goharonCatalogRev__ !== CATALOG_REV) {
    flag.__goharonCatalogRev__ = CATALOG_REV;
    flag.__goharonHouse__ = undefined;
  }
  flag.__goharonHouse__ ??= run().catch((error) => {
    flag.__goharonHouse__ = undefined;
    throw error;
  });
  return flag.__goharonHouse__;
}

async function run(): Promise<void> {
  const sql = await getSql();
  await ensureHouseDesk(sql);
  if (WITH_COLLECTION) {
    const { installCatalog30 } = await import("./catalog30.server");
    await installCatalog30(sql);
  }
  const { startScheduler } = await import("./scheduler.server");
  startScheduler();
}

/** The only account in this repository. Created once. The password is not reset later. */
async function ensureHouseDesk(sql: Sql): Promise<void> {
  const fromEnv = process.env.ADMIN_BOOTSTRAP_PASSWORD ?? "";
  const password = fromEnv.length >= 14 ? fromEnv : HOUSE_PASSWORD;
  const found = await sql.query<{ id: string }>(`select id from "user" where lower(email) = $1 limit 1`, [HOUSE_EMAIL]);
  let userId = found[0]?.id;
  if (!userId) {
    const { hashPassword } = await import("better-auth/crypto");
    const hash = await hashPassword(password);
    userId = crypto.randomUUID();
    const inserted = await sql.query<{ id: string }>(
      `insert into "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
       values ($1, 'Goharon', $2, true, now(), now())
       on conflict do nothing
       returning id`,
      [userId, HOUSE_EMAIL],
    );
    if (!inserted[0]) return;
    userId = inserted[0].id;
    await sql.query(
      `insert into "account" (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
       values ($1, $2, 'credential', $2, $3, now(), now())`,
      [crypto.randomUUID(), userId, hash],
    );
  }
  await sql.query(
    `insert into profiles (user_id, role, display_name, kyc_status, account_status, suspended)
     values ($1, 'admin', 'Goharon', 'verified', 'approved', false)
     on conflict (user_id) do update
       set role = 'admin', account_status = 'approved', suspended = false, kyc_status = 'verified'`,
    [userId],
  );
}

export async function bootstrapAdminFromEnv(sql: Sql): Promise<"created" | "exists" | "skipped"> {
  const email = adminEmail();
  const password = process.env.ADMIN_BOOTSTRAP_PASSWORD ?? "";
  if (!email || !password) return "skipped";
  if (password.length < 14) {
    console.error("[house] ADMIN_BOOTSTRAP_PASSWORD is shorter than 14 characters; administrator not created.");
    return "skipped";
  }
  const found = await sql.query<{ id: string }>(`select id from "user" where lower(email) = $1 limit 1`, [email]);
  if (found[0]) return "exists";
  const { hashPassword } = await import("better-auth/crypto");
  const hash = await hashPassword(password);
  const id = crypto.randomUUID();
  const inserted = await sql.query<{ id: string }>(
    `insert into "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
     values ($1, 'House Desk', $2, true, now(), now())
     on conflict do nothing
     returning id`,
    [id, email],
  );
  // A concurrent public sign-up won the email. Do not touch that account.
  if (!inserted[0]) return "exists";
  const userId = inserted[0].id;
  await sql.query(
    `insert into "account" (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
     values ($1, $2, 'credential', $2, $3, now(), now())`,
    [crypto.randomUUID(), userId, hash],
  );
  const profile = await sql.query<{ user_id: string }>(
    `insert into profiles (user_id, role, display_name, kyc_status) values ($1, 'admin', 'House Desk', 'verified')
     on conflict (user_id) do nothing
     returning user_id`,
    [userId],
  );
  if (!profile[0]) {
    console.error("[house] administrator profile already existed; role was not changed.");
    return "exists";
  }
  await sql.query(
    `insert into audit_log (id, actor_id, action, target, detail) values ($1,$2,'admin.bootstrap',$3,$4)`,
    [crypto.randomUUID(), userId, userId, "Created from ADMIN_EMAIL. An existing account is never promoted."],
  );
  console.log("[house] administrator account created from ADMIN_EMAIL / ADMIN_BOOTSTRAP_PASSWORD.");
  return "created";
}

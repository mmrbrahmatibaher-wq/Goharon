/**
 * Registrations stay closed until the desk approves them.
 * The password is already stored by Better Auth; approval only opens the door
 * and sends one letter. A rejection never deletes the row, so the decision
 * stays in the audit log.
 */
import { getSql, withTransaction } from "@/lib/db";
import { canonicalOrigin } from "./origin.server";
import { enqueueLetter } from "./mail/outbox.server";
import { approvalLetter } from "./mail/templates";
import { isPrincipalEmail } from "@/lib/maison/principal";

export type AccountStatus = "pending" | "approved" | "rejected";

export async function accountGate(email: string): Promise<AccountStatus | "missing"> {
  const sql = await getSql();
  const rows = await sql.query<{ role: string | null; account_status: string | null }>(
    `select p.role, p.account_status
       from "user" u
       left join profiles p on p.user_id = u.id
      where lower(u.email) = $1
      limit 1`,
    [email.trim().toLowerCase()],
  );
  const row = rows[0];
  if (!row) return "missing";
  if (row.role === "admin") return "approved";
  if (row.account_status === "pending" || row.account_status === "rejected") return row.account_status;
  return "approved";
}

/** Called the moment sign-up succeeds, before the browser is told. */
export async function markSignupPending(email: string): Promise<void> {
  const sql = await getSql();
  const users = await sql.query<{ id: string }>(
    `select id from "user" where lower(email) = $1 limit 1`,
    [email.trim().toLowerCase()],
  );
  const user = users[0];
  if (!user) return;
  await sql.query(
    `insert into profiles (user_id, role, display_name, kyc_status, account_status)
     select u.id, 'member', u.name, 'none', 'pending' from "user" u where u.id = $1
     on conflict (user_id) do nothing`,
    [user.id],
  );
  await sql.query(
    `update profiles set account_status = 'pending'
      where user_id = $1 and role <> 'admin' and account_status <> 'rejected'`,
    [user.id],
  );
}

async function flushMail(): Promise<void> {
  try {
    const { runMailWorker } = await import("./mail/outbox.server");
    await runMailWorker({ limit: 5 });
  } catch (err) {
    console.error(
      JSON.stringify({
        level: "error",
        event: "approval_mail.flush_failed",
        message: err instanceof Error ? err.message : "flush failed",
      }),
    );
  }
}

export async function decideApplication(
  actorId: string,
  targetId: string,
  decision: "approved" | "rejected",
): Promise<{ ok: true } | { ok: false; error: string }> {
  const sql = await getSql();
  const actors = await sql.query<{ role: string | null }>(
    `select role from profiles where user_id = $1`,
    [actorId],
  );
  if (actors[0]?.role !== "admin") return { ok: false, error: "Only a house administrator can do that." };
  if (actorId === targetId) return { ok: false, error: "You cannot review your own account." };

  const queued = await withTransaction(async (tx) => {
    const rows = await tx.query<{
      id: string;
      email: string | null;
      name: string | null;
      first_name: string | null;
      role: string | null;
    }>(
      `select u.id, u.email, u.name, p.first_name, p.role
         from "user" u
         left join profiles p on p.user_id = u.id
        where u.id = $1
        for update of u`,
      [targetId],
    );
    const person = rows[0];
    if (!person) return { ok: false as const, error: "That account was not found." };
    if (person.role === "admin" || isPrincipalEmail(person.email)) {
      return { ok: false as const, error: "The principal administrator stays active." };
    }
    await tx.query(
      `insert into profiles (user_id, role, display_name, kyc_status, account_status)
       values ($1, 'member', $2, 'none', $3)
       on conflict (user_id) do update set account_status = excluded.account_status`,
      [targetId, person.name, decision],
    );
    if (decision === "approved") {
      await tx.query(`update "user" set "emailVerified" = true, "updatedAt" = now() where id = $1`, [
        targetId,
      ]);
    } else {
      await tx.query(`delete from "session" where "userId" = $1`, [targetId]);
    }
    await tx.query(
      `insert into audit_log (id, actor_id, action, target, detail) values ($1,$2,$3,$4,$5)`,
      [crypto.randomUUID(), actorId, decision === "approved" ? "user.approve" : "user.reject", targetId, decision],
    );
    if (decision !== "approved" || !person.email) return { ok: true as const, email: null as string | null, name: "" };
    return {
      ok: true as const,
      email: person.email,
      name: person.first_name || (person.name ?? "").split(" ")[0] || "",
    };
  });
  if (!queued.ok) return queued;
  if (queued.email) {
    const origin = canonicalOrigin();
    const letter = approvalLetter({ firstName: queued.name, origin });
    await enqueueLetter(sql, {
      dedupeKey: `approved-${targetId}`,
      kind: "approved",
      userId: targetId,
      to: queued.email,
      letter,
      link: `${origin}/login`,
    });
    await flushMail();
  }
  return { ok: true };
}

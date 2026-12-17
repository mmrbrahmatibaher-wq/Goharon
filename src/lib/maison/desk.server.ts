import { getSql } from "@/lib/db";

export async function noteVisit(category: string, visitor: string): Promise<void> {
  const month = new Date().toISOString().slice(0, 7);
  const cat = category.trim().toLowerCase().slice(0, 40) || "site";
  const who = visitor.trim().slice(0, 80);
  if (!/^[a-z0-9-]{8,80}$/i.test(who)) return;
  const sql = await getSql();
  await sql.query(
    `insert into house_visits (month, category, visitor) values ($1, $2, $3) on conflict do nothing`,
    [month, cat, who],
  );
}

async function requireAdmin(userId: string) {
  const sql = await getSql();
  const rows = await sql.query<{ role: string | null; suspended: boolean | null }>(
    `select role, suspended from profiles where user_id = $1`,
    [userId],
  );
  if (rows[0]?.role !== "admin" || rows[0]?.suspended) throw new Error("Only a house administrator can do that.");
}

export async function houseArchive(userId: string) {
  await requireAdmin(userId);
  const sql = await getSql();
  const visits = await sql.query<{ month: string; category: string; visitors: number }>(
    `select month, category, count(*)::int as visitors from house_visits group by month, category order by month desc, visitors desc`,
  );
  const stock = await sql.query<{ category: string; listed: number; hidden: number }>(
    `select category,
            count(*) filter (where status = 'published' and archived_at is null)::int as listed,
            count(*) filter (where archived_at is not null)::int as hidden
       from lots group by category order by category`,
  );
  const bids = await sql.query<{ month: string; category: string; bidders: number; bids: number }>(
    `select to_char(date_trunc('month', b.created_at), 'YYYY-MM') as month,
            l.category,
            count(distinct b.user_id)::int as bidders,
            count(*)::int as bids
       from bids b join lots l on l.id = b.lot_id
      group by 1, 2
      order by 1 desc, 4 desc`,
  );
  return { visits, stock, bids };
}

async function admin(userId: string) {
  await requireAdmin(userId);
}

export async function postSupport(input: { clientKey: string; email: string; body: string }): Promise<{ ok: true } | { ok: false; error: string }> {
  const body = input.body.trim().slice(0, 2000);
  const clientKey = input.clientKey.trim();
  if (body.length < 2) return { ok: false, error: "Write a short message." };
  if (!/^[a-z0-9-]{8,80}$/i.test(clientKey)) return { ok: false, error: "The house could not keep this message." };
  const email = input.email.trim().toLowerCase().slice(0, 254);
  const sql = await getSql();
  await sql.query(
    `insert into support_notes (id, client_key, email, body) values ($1, $2, $3, $4)`,
    [crypto.randomUUID(), clientKey, email.includes("@") ? email : null, body],
  );
  return { ok: true };
}

export async function mySupport(clientKey: string) {
  if (!/^[a-z0-9-]{8,80}$/i.test(clientKey)) return [];
  const sql = await getSql();
  return sql.query<{ id: string; body: string; reply: string | null; created_at: string }>(
    `select id, body, reply, created_at from support_notes where client_key = $1 order by created_at asc limit 40`,
    [clientKey],
  );
}

export async function listSupport(userId: string) {
  await admin(userId);
  const sql = await getSql();
  return sql.query<{ id: string; email: string | null; body: string; reply: string | null; created_at: string }>(
    `select id, email, body, reply, created_at from support_notes order by created_at desc limit 80`,
  );
}

export async function replySupport(userId: string, id: string, reply: string): Promise<{ ok: true } | { ok: false; error: string }> {
  await admin(userId);
  const text = reply.trim().slice(0, 2000);
  if (text.length < 2) return { ok: false, error: "Write a reply." };
  const sql = await getSql();
  const rows = await sql.query<{ id: string }>(
    `update support_notes set reply = $2, replied_at = now() where id = $1 returning id`,
    [id, text],
  );
  if (!rows[0]) return { ok: false, error: "That message was not found." };
  return { ok: true };
}

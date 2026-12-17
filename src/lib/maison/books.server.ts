import { getSql } from "@/lib/db";

async function requireAdmin(userId: string) {
  const sql = await getSql();
  const rows = await sql.query<{ role: string | null; suspended: boolean | null }>(
    `select role, suspended from profiles where user_id = $1`,
    [userId],
  );
  if (rows[0]?.role !== "admin" || rows[0]?.suspended) throw new Error("Only a house administrator can do that.");
}

type Sale = {
  title: string;
  lotNo: string;
  category: string;
  hammer: number;
  premium: number;
  at: string;
};

export async function houseBooks(userId: string) {
  await requireAdmin(userId);
  const sql = await getSql();
  const sales = await sql.query<{
    title: string;
    lot_no: string;
    category: string;
    amount: number;
    buyer_premium_bps: number;
    created_at: string;
  }>(
    `select l.title, l.lot_no, l.category, r.amount, l.buyer_premium_bps, r.created_at
       from sale_results r
       join lots l on l.id = r.lot_id
      where coalesce(r.legacy_duplicate, false) = false
        and r.forfeited_at is null
      order by r.created_at desc`,
  );
  const rows: Sale[] = sales.map((row) => {
    const hammer = Number(row.amount) || 0;
    const bps = Number(row.buyer_premium_bps) || 0;
    return {
      title: String(row.title),
      lotNo: String(row.lot_no),
      category: String(row.category),
      hammer,
      premium: Math.round((hammer * bps) / 10_000),
      at: new Date(row.created_at).toISOString(),
    };
  });
  const monthMap = new Map<string, { hammer: number; premium: number; count: number }>();
  const yearMap = new Map<string, { hammer: number; premium: number; count: number }>();
  for (const sale of rows) {
    const month = sale.at.slice(0, 7);
    const year = sale.at.slice(0, 4);
    const m = monthMap.get(month) ?? { hammer: 0, premium: 0, count: 0 };
    m.hammer += sale.hammer;
    m.premium += sale.premium;
    m.count += 1;
    monthMap.set(month, m);
    const y = yearMap.get(year) ?? { hammer: 0, premium: 0, count: 0 };
    y.hammer += sale.hammer;
    y.premium += sale.premium;
    y.count += 1;
    yearMap.set(year, y);
  }
  const budgets = await sql.query<{ month: string; cents: number; note: string | null }>(
    `select month, cents, note from house_budgets order by month desc`,
  );
  return {
    sales: rows,
    months: [...monthMap.entries()].map(([month, value]) => ({ month, ...value })).sort((a, b) => b.month.localeCompare(a.month)),
    years: [...yearMap.entries()].map(([year, value]) => ({ year, ...value })).sort((a, b) => b.year.localeCompare(a.year)),
    budgets: budgets.map((row) => ({ month: row.month, cents: Number(row.cents) || 0, note: row.note ?? "" })),
    hammer: rows.reduce((sum, sale) => sum + sale.hammer, 0),
    premium: rows.reduce((sum, sale) => sum + sale.premium, 0),
  };
}

export async function setHouseBudget(userId: string, month: string, dollars: string, note: string) {
  await requireAdmin(userId);
  const amount = Number(dollars.replace(/,/g, ""));
  if (!Number.isFinite(amount) || amount < 0 || amount > 1_000_000_000) {
    return { ok: false as const, error: "Enter a budget in dollars." };
  }
  const sql = await getSql();
  await sql.query(
    `insert into house_budgets (month, cents, note) values ($1, $2, $3)
     on conflict (month) do update set cents = excluded.cents, note = excluded.note`,
    [month, Math.round(amount * 100), note.trim().slice(0, 200)],
  );
  return { ok: true as const };
}

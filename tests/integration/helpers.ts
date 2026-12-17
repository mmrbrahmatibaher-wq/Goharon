import { getSql } from "@/lib/db";
import type { LotPayload } from "@/lib/maison/types";

export const hasDb = Boolean(process.env.DATABASE_URL);

export async function makeUser(
  opts: { role?: "admin" | "member"; complete?: boolean; email?: string; verified?: boolean } = {},
) {
  const sql = await getSql();
  const id = crypto.randomUUID();
  const email = opts.email ?? `u-${id.slice(0, 8)}@test.invalid`;
  await sql.query(
    `insert into "user" (id, name, email, "emailVerified", "createdAt", "updatedAt") values ($1, $2, $3, $4, now(), now())`,
    [id, `Test ${id.slice(0, 4)}`, email, opts.verified ?? true],
  );
  const complete = opts.complete ?? true;
  await sql.query(
    `insert into profiles (user_id, role, display_name, first_name, last_name, phone, occupation)
     values ($1, $2, 'Test', $3, $4, $5, $6)`,
    [
      id,
      opts.role ?? "member",
      complete ? "Test" : null,
      complete ? "Bidder" : null,
      complete ? "+1 555 0100" : null,
      complete ? "Engineer" : null,
    ],
  );
  return { id, email };
}

export function payload(over: Partial<LotPayload> = {}): LotPayload {
  const start = new Date(Date.now() - 60_000);
  const end = new Date(Date.now() + 60 * 60_000);
  return {
    title: "Test ring",
    titleEn: "Test ring",
    category: "rings",
    subcategory: "",
    summary: "s",
    description: "d",
    metal: "yellow-gold",
    karat: "",
    metalWeightG: "",
    gemstone: "",
    gemWeightCt: "",
    gemNature: "",
    treatment: "",
    laboratory: "",
    certificateNo: "",
    certStatus: "pending",
    brand: "",
    condition: "new",
    ringSize: "",
    chainLength: "",
    era: "",
    provenance: "",
    setPieces: "",
    highJewelry: false,
    billboard: false,
    images: ["/reference/missing-photo.svg"],
    video: "",
    model: "",
    startingPrice: "100",
    minIncrement: "10",
    reservePrice: "",
    estimateLow: "",
    estimateHigh: "",
    buyerPremium: "15",
    startsAt: start.toISOString(),
    endsAt: end.toISOString(),
    publish: true,
    ...over,
  };
}

/** Move a running lot's clock into the past. After the first bid the database
 * allows this only when the house marks the statement as an early close. */
export async function endNow(lotId: string) {
  const sql = await getSql();
  await sql.query(
    `update lots set ends_at = now() - interval '1 second'
      where id = $1 and (select set_config('goharon.lifecycle', 'close-now', true)) = 'close-now'`,
    [lotId],
  );
}

export async function count(sqlText: string, params: unknown[] = []): Promise<number> {
  const sql = await getSql();
  const rows = await sql.query<{ n: number }>(sqlText, params);
  return Number(rows[0]?.n ?? 0);
}

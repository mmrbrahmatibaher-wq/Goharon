import { describe, expect, it } from "vitest";
import { getSql } from "@/lib/db";
import { awardNamedBuyer } from "@/lib/maison/award.server";

const EMAIL = "mmrb.rahmatibaher@gmail.com";

async function user(email: string) {
  const sql = await getSql();
  const id = crypto.randomUUID();
  await sql.query(
    `insert into "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
     values ($1, 'Buyer', $2, true, now(), now())`,
    [id, email],
  );
  return id;
}

async function lot(price: number) {
  const sql = await getSql();
  const id = crypto.randomUUID();
  await sql.query(
    `insert into lots (id, slug, lot_no, title, category, image, starting_price, min_increment, starts_at, ends_at, status)
     values ($1, $2, $3, $4, 'watches', '/media/sandbox-test.jpg', $5, 100, now() - interval '1 hour', now() + interval '2 days', 'published')`,
    [id, `slug-${id.slice(0, 8)}`, `no-${id.slice(0, 8)}`, `Piece ${price}`, price],
  );
  return id;
}

describe("named award", () => {
  it("gives only the cheapest open lot to the named account", async () => {
    expect(await awardNamedBuyer()).toBe("missing-user");
    const other = await user("someone-else@example.com");
    const dear = await lot(500_000);
    const cheap = await lot(90_000);
    const winner = await user(EMAIL);
    expect(await awardNamedBuyer()).toBe("awarded");
    expect(await awardNamedBuyer()).toBe("already");

    const sql = await getSql();
    const sales = await sql.query<{ user_id: string; lot_id: string; amount: number }>(
      `select user_id, lot_id, amount from sale_results where id = 'sale-award-rahmati'`,
    );
    expect(sales).toEqual([{ user_id: winner, lot_id: cheap, amount: 90_000 }]);
    const others = await sql.query(`select id from sale_results where user_id = $1`, [other]);
    expect(others).toEqual([]);
    const still = await sql.query<{ outcome: string | null }>(
      `select outcome from lots where id = $1`,
      [dear],
    );
    expect(still[0]?.outcome).toBeNull();
    const country = await sql.query<{ country: string }>(
      `select country from profiles where user_id = $1`,
      [winner],
    );
    expect(country[0]?.country).toBe("Iran");
  });
});

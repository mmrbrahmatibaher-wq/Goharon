/**
 * Challenge-4 criteria + QA blockers: unique winner, immutable finalization,
 * preserved history, relist with a new id, soft archive, real concurrency.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { getSql } from "@/lib/db";
import { finalizeDue, finalizeLot } from "@/lib/maison/lifecycle.server";
import * as Q from "@/lib/maison/queries.server";
import { count, endNow, hasDb, makeUser, payload } from "./helpers";

describe.skipIf(!hasDb)("auction lifecycle (PostgreSQL)", () => {
  let admin: { id: string };
  beforeAll(async () => {
    admin = await makeUser({ role: "admin" });
  });

  async function newLot(over = {}) {
    const res = await Q.createLot(admin.id, payload(over));
    if (!res.ok) throw new Error(res.error);
    return res.data;
  }

  it("C3/AUC-01: an ended, sold lot cannot be edited back open; one sale per lot; one winner letter", async () => {
    const a = await makeUser();
    const b = await makeUser();
    const lot = await newLot();
    expect((await Q.placeBid(a.id, lot.id, "100", null)).ok).toBe(true);
    await endNow(lot.id);
    expect(await finalizeLot(lot.id)).toBe("sold");
    // Admin tries to re-open by moving endsAt into the future.
    const reopen = await Q.updateLot(
      admin.id,
      lot.id,
      payload({ endsAt: new Date(Date.now() + 3_600_000).toISOString() }),
    );
    expect(reopen.ok).toBe(false);
    // Nobody can bid afterwards.
    expect((await Q.placeBid(b.id, lot.id, "500", null)).ok).toBe(false);
    // Even raw SQL cannot rewrite the finalized lot or its sale.
    const sql = await getSql();
    await expect(
      sql.query(`update lots set ends_at = now() + interval '1 day' where id = $1`, [lot.id]),
    ).rejects.toThrow(/finalized/);
    await expect(
      sql.query(`update sale_results set amount = 1 where lot_id = $1`, [lot.id]),
    ).rejects.toThrow();
    await expect(
      sql.query(
        `insert into sale_results (id, lot_id, user_id, title, amount, ended_at, pay_due_at) values ($1,$2,$3,'x',999,now(),now())`,
        [crypto.randomUUID(), lot.id, b.id],
      ),
    ).rejects.toThrow();
    expect(await finalizeLot(lot.id)).toBe(null); // idempotent
    expect(
      await count(
        `select count(*)::int n from sale_results where lot_id = $1 and not legacy_duplicate`,
        [lot.id],
      ),
    ).toBe(1);
    expect(
      await count(`select count(*)::int n from house_letters where kind = 'win' and user_id = $1`, [
        a.id,
      ]),
    ).toBe(1);
  });

  it("C3/AUC-02: extend never deletes bids — refused once a lot had bids; relist creates a new id and keeps history", async () => {
    const a = await makeUser();
    const lot = await newLot({ reservePrice: "1000" });
    expect((await Q.placeBid(a.id, lot.id, "100", null)).ok).toBe(true);
    await endNow(lot.id);
    expect(await finalizeLot(lot.id)).toBe("unsold"); // reserve not met
    const ext = await Q.extendLot(admin.id, lot.id, 6, "hours");
    expect(ext.ok).toBe(false);
    expect(await count(`select count(*)::int n from bids where lot_id = $1`, [lot.id])).toBe(1);
    const re = await Q.relist(admin.id, lot.id, 2, "days", null);
    expect(re.ok).toBe(true);
    if (!re.ok) return;
    const fresh = (re.data as { id: string }).id;
    expect(fresh).not.toBe(lot.id);
    const sql = await getSql();
    const [old] = await sql.query<{ relisted_to: string; bid_count: number; outcome: string }>(
      `select relisted_to, bid_count, outcome from lots where id = $1`,
      [lot.id],
    );
    expect(old.relisted_to).toBe(fresh);
    expect(Number(old.bid_count)).toBe(1);
    expect(old.outcome).toBe("unsold");
    expect(await count(`select count(*)::int n from bids where lot_id = $1`, [lot.id])).toBe(1);
    expect(await count(`select count(*)::int n from bids where lot_id = $1`, [fresh])).toBe(0);
    // A second relist of the same lot is refused.
    expect((await Q.relist(admin.id, lot.id, 2, "days", null)).ok).toBe(false);
  });

  it("extend works only for an unsold lot that never had a bid (same id, hours or days)", async () => {
    const lot = await newLot();
    await endNow(lot.id);
    expect(await finalizeLot(lot.id)).toBe("unsold");
    const ext = await Q.extendLot(admin.id, lot.id, 2, "days");
    expect(ext.ok).toBe(true);
    const live = await Q.getLotLive(lot.id);
    expect(live?.phase).toBe("live");
    expect(new Date(live!.endsAt).getTime()).toBeGreaterThan(Date.now() + 47 * 3_600_000);
  });

  it("C3/AUC-03: archive is soft; bids and the bidder's history survive; physical deletes are refused", async () => {
    const a = await makeUser();
    const lot = await newLot();
    expect((await Q.placeBid(a.id, lot.id, "100", null)).ok).toBe(true);
    // A running sale with bids cannot be hidden; it must end first.
    expect((await Q.archive(admin.id, lot.id, true)).ok).toBe(false);
    await endNow(lot.id);
    const arch = await Q.archive(admin.id, lot.id, true);
    expect(arch.ok).toBe(true);
    expect(
      await count(`select count(*)::int n from sale_results where lot_id = $1`, [lot.id]),
    ).toBe(1);
    expect(await Q.getLotBySlug(lot.slug)).toBe(null); // gone from the public site
    expect(await count(`select count(*)::int n from bids where lot_id = $1`, [lot.id])).toBe(1);
    const account = await Q.getAccount(a.id);
    expect(JSON.stringify(account)).toContain(lot.id);
    const sql = await getSql();
    await expect(sql.query(`delete from lots where id = $1`, [lot.id])).rejects.toThrow(/archive/);
    await expect(sql.query(`delete from bids where lot_id = $1`, [lot.id])).rejects.toThrow(
      /append-only/,
    );
    await expect(
      sql.query(`update bids set amount = 1 where lot_id = $1`, [lot.id]),
    ).rejects.toThrow(/append-only/);
  });

  it("concurrency: 20 simultaneous identical bids → exactly one accepted", async () => {
    const lot = await newLot();
    const users = await Promise.all(Array.from({ length: 20 }, () => makeUser()));
    const results = await Promise.all(users.map((u) => Q.placeBid(u.id, lot.id, "100", null)));
    expect(results.filter((r) => r.ok).length).toBe(1);
    expect(await count(`select count(*)::int n from bids where lot_id = $1`, [lot.id])).toBe(1);
  });

  it("concurrency/AUC-06: 20 simultaneous ladder bids → sequence order equals amount order, no gaps", async () => {
    const lot = await newLot();
    const users = await Promise.all(Array.from({ length: 20 }, () => makeUser()));
    await Promise.all(users.map((u, i) => Q.placeBid(u.id, lot.id, String(100 + i * 50), null)));
    const sql = await getSql();
    const rows = await sql.query<{ amount: string; seq: number }>(
      `select amount, seq from bids where lot_id = $1 order by seq`,
      [lot.id],
    );
    const amounts = rows.map((r) => Number(r.amount));
    expect([...amounts].sort((x, y) => x - y)).toEqual(amounts);
    expect(rows.map((r) => Number(r.seq))).toEqual(rows.map((_, i) => i + 1));
    const [l] = await sql.query<{ current_bid: string; bid_count: number }>(
      `select current_bid, bid_count from lots where id = $1`,
      [lot.id],
    );
    expect(Number(l.current_bid)).toBe(Math.max(...amounts));
    expect(Number(l.bid_count)).toBe(rows.length);
  });

  it("concurrency: 20 simultaneous finalizers → one sale, one winner letter", async () => {
    const a = await makeUser();
    const lot = await newLot();
    expect((await Q.placeBid(a.id, lot.id, "100", null)).ok).toBe(true);
    await endNow(lot.id);
    const outcomes = await Promise.all(Array.from({ length: 20 }, () => finalizeLot(lot.id)));
    expect(outcomes.filter((o) => o === "sold").length).toBe(1);
    await Promise.all(Array.from({ length: 5 }, () => finalizeDue({ force: true })));
    expect(
      await count(`select count(*)::int n from sale_results where lot_id = $1`, [lot.id]),
    ).toBe(1);
    expect(
      await count(`select count(*)::int n from house_letters where kind='win' and user_id = $1`, [
        a.id,
      ]),
    ).toBe(1);
    // Unique winner-event key, written with the unique sale result.
    expect(
      await count(`select count(*)::int n from house_letters where sale_id = $1`, [
        `win-${lot.id}`,
      ]),
    ).toBe(1);
    const sql = await getSql();
    await expect(
      sql.query(
        `insert into house_letters (id, sale_id, kind, user_id, to_email, subject, body_text, body_html, pay_url, status) values ($1, $2, 'win', $3, 'x@test.invalid', 's', 't', 'h', 'u', 'pending')`,
        [crypto.randomUUID(), `win-${lot.id}`, a.id],
      ),
    ).rejects.toThrow();
  });

  it("AUC-10: a retried bid with the same idempotency key returns the original success", async () => {
    const a = await makeUser();
    const lot = await newLot();
    const key = crypto.randomUUID();
    const runs = await Promise.all(
      Array.from({ length: 10 }, () => Q.placeBid(a.id, lot.id, "100", key)),
    );
    expect(runs.every((r) => r.ok)).toBe(true);
    expect(runs.filter((r) => r.ok && !r.data.replayed).length).toBe(1);
    expect(await count(`select count(*)::int n from bids where lot_id = $1`, [lot.id])).toBe(1);
  });

  it("AUC-09: the current leader cannot raise against themselves", async () => {
    const a = await makeUser();
    const lot = await newLot();
    expect((await Q.placeBid(a.id, lot.id, "100", null)).ok).toBe(true);
    const again = await Q.placeBid(a.id, lot.id, "200", null);
    expect(again.ok).toBe(false);
  });

  it("AUC-07: anti-snipe extends a bounded number of times", async () => {
    const lot = await newLot();
    const sql = await getSql();
    await sql.query(`update lots set ends_at = now() + interval '30 seconds' where id = $1`, [
      lot.id,
    ]);
    const users = await Promise.all(Array.from({ length: 60 }, () => makeUser()));
    let amount = 100;
    for (const u of users) {
      await sql.query(
        `update lots set ends_at = least(ends_at, now() + interval '30 seconds')
          where id = $1 and (select set_config('goharon.lifecycle', 'close-now', true)) = 'close-now'`,
        [lot.id],
      );
      const r = await Q.placeBid(u.id, lot.id, String(amount), null);
      expect(r.ok).toBe(true);
      amount += 10;
    }
    const [row] = await sql.query<{ snipe_extensions: number; ends_at: Date }>(
      `select snipe_extensions, ends_at from lots where id = $1`,
      [lot.id],
    );
    expect(Number(row.snipe_extensions)).toBeLessThan(60);
    expect(Number(row.snipe_extensions)).toBeGreaterThan(0);
    expect(new Date(row.ends_at).getTime() - Date.now()).toBeLessThanOrEqual(31_000);
  });

  it("AUC-14: buyer's premium and close time are locked after the first bid; AUC-16 close needs a reason", async () => {
    const a = await makeUser();
    const lot = await newLot();
    expect((await Q.placeBid(a.id, lot.id, "100", null)).ok).toBe(true);
    const premium = await Q.updateLot(admin.id, lot.id, { ...payload(), buyerPremium: "25" });
    expect(premium.ok).toBe(false);
    expect((await Q.closeLot(admin.id, lot.id, "")).ok).toBe(false);
    expect((await Q.closeLot(admin.id, lot.id, "Consignor withdrew in writing")).ok).toBe(true);
    expect(
      await count(
        `select count(*)::int n from audit_log where target = $1 and action = 'lot.close' and detail like '%Consignor withdrew%'`,
        [lot.id],
      ),
    ).toBe(1);
  });

  it("AUC-04/AUC-05/AUC-08/DB-05: windows and money are validated with one shared cap", async () => {
    const past = await Q.createLot(
      admin.id,
      payload({
        startsAt: new Date(Date.now() - 7_200_000).toISOString(),
        endsAt: new Date(Date.now() - 3_600_000).toISOString(),
      }),
    );
    expect(past.ok).toBe(false);
    expect((await Q.createLot(admin.id, payload({ startingPrice: "60000000" }))).ok).toBe(false); // > US$50M cap
    const big = await Q.createLot(
      admin.id,
      payload({ startingPrice: "30000000", minIncrement: "1000" }),
    );
    expect(big.ok).toBe(true); // > int4 range, stored as bigint
    const a = await makeUser();
    const lot = await newLot();
    expect((await Q.placeBid(a.id, lot.id, "1e3", null)).ok).toBe(false);
    expect((await Q.placeBid(a.id, lot.id, "1130.005", null)).ok).toBe(false);
    expect((await Q.placeBid(a.id, lot.id, "-5", null)).ok).toBe(false);
  });

  it("DB-01: CHECK constraints reject invalid rows written directly", async () => {
    const sql = await getSql();
    const lot = await newLot();
    const u = await makeUser();
    await expect(
      sql.query(`insert into bids (id, lot_id, user_id, amount, seq) values ($1,$2,$3,-5,99)`, [
        crypto.randomUUID(),
        lot.id,
        u.id,
      ]),
    ).rejects.toThrow();
    await expect(
      sql.query(`update lots set status = 'bogus' where id = $1`, [lot.id]),
    ).rejects.toThrow();
    await expect(
      sql.query(`update lots set image = 'javascript:alert(1)' where id = $1`, [lot.id]),
    ).rejects.toThrow();
  });

  it("AUC-12: public history uses stable per-lot pseudonyms and pages", async () => {
    const lot = await newLot();
    const users = await Promise.all(Array.from({ length: 3 }, () => makeUser()));
    let amount = 100;
    for (let round = 0; round < 15; round++) {
      const r = await Q.placeBid(users[round % 3].id, lot.id, String(amount), null);
      expect(r.ok).toBe(true);
      amount += 10;
    }
    const page = await Q.getLotBids(lot.id, null);
    expect(page.total).toBe(15);
    const labels = new Set(page.items.map((b) => b.bidder));
    expect(labels.size).toBe(3);
    const bySeq = page.items.map((b) => b.seq);
    expect(bySeq).toEqual([...bySeq].sort((x, y) => Number(y) - Number(x)));
    expect(JSON.stringify(page)).not.toContain(users[0].id);
  });

  it("AUC-13: with a scheduler configured, public reads do not write; the scheduler finalizes", async () => {
    const a = await makeUser();
    const lot = await newLot();
    expect((await Q.placeBid(a.id, lot.id, "100", null)).ok).toBe(true);
    await endNow(lot.id);
    await Q.queryLots({});
    await Q.getLotBySlug(lot.slug);
    expect(
      await count(`select count(*)::int n from lots where id = $1 and finalized_at is not null`, [
        lot.id,
      ]),
    ).toBe(0);
    expect((await Q.getLotLive(lot.id))?.phase).toBe("ended");
    await finalizeDue({ force: true });
    expect(
      await count(`select count(*)::int n from lots where id = $1 and outcome = 'sold'`, [lot.id]),
    ).toBe(1);
  });

  it("PERF-01: the polling payload stays tiny", async () => {
    const lot = await newLot();
    const live = await Q.getLotLive(lot.id);
    expect(JSON.stringify(live).length).toBeLessThan(2048);
  });

  it("AUC-11: payloads carry the server clock", async () => {
    const home = await Q.getHomeData();
    expect(Math.abs(Date.parse(home.serverNow) - Date.now())).toBeLessThan(5_000);
  });
});

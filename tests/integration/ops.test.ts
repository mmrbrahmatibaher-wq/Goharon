/**
 * QA DB-03 (rollback on a mid-operation failure), MAIL-02 (winner mail with no
 * page views), DB-02 (no orphaning of history), DB-09 (indexes used).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getSql, withTransaction } from "@/lib/db";
import * as Q from "@/lib/maison/queries.server";
import { count, endNow, hasDb, makeUser, payload } from "./helpers";

describe.skipIf(!hasDb)("operations (PostgreSQL)", () => {
  let admin: { id: string };
  beforeAll(async () => {
    admin = await makeUser({ role: "admin" });
  });
  afterAll(() => {
    const g = globalThis as { __goharonScheduler__?: ReturnType<typeof setInterval> };
    if (g.__goharonScheduler__) clearInterval(g.__goharonScheduler__);
    g.__goharonScheduler__ = undefined;
  });

  async function newLot(over = {}) {
    const res = await Q.createLot(admin.id, payload(over));
    if (!res.ok) throw new Error(res.error);
    return res.data;
  }

  it("DB-03: a failure part-way through a multi-step write rolls everything back", async () => {
    const lot = await newLot();
    const before = await count(`select count(*)::int n from audit_log where target = $1`, [lot.id]);
    await expect(
      withTransaction(async (tx) => {
        await tx.query(`update lots set title = 'half-written' where id = $1`, [lot.id]);
        await tx.query(
          `insert into audit_log (id, actor_id, action, target, detail) values (gen_random_uuid()::text, $1, 'test', $2, 'x')`,
          [admin.id, lot.id],
        );
        throw new Error("injected failure between statements");
      }),
    ).rejects.toThrow("injected failure");
    expect(
      await count(`select count(*)::int n from lots where id = $1 and title = 'half-written'`, [
        lot.id,
      ]),
    ).toBe(0);
    expect(await count(`select count(*)::int n from audit_log where target = $1`, [lot.id])).toBe(
      before,
    );
  });

  it("DB-03: if the audit write fails, updateLot's lot change is rolled back too (fault injection)", async () => {
    const lot = await newLot();
    const sql = await getSql();
    await sql.query(
      `create or replace function test_fail_audit() returns trigger language plpgsql as $$
      begin if new.action = 'lot.update' then raise exception 'injected audit failure'; end if; return new; end $$`,
      [],
    );
    await sql.query(
      `create trigger test_fail_audit before insert on audit_log for each row execute function test_fail_audit()`,
      [],
    );
    try {
      await expect(
        Q.updateLot(
          admin.id,
          lot.id,
          payload({ title: "Renamed during fault", titleEn: "Renamed during fault" }),
        ),
      ).rejects.toThrow();
      expect(
        await count(
          `select count(*)::int n from lots where id = $1 and title = 'Renamed during fault'`,
          [lot.id],
        ),
      ).toBe(0);
    } finally {
      await sql.query(`drop trigger if exists test_fail_audit on audit_log`, []);
      await sql.query(`drop function if exists test_fail_audit()`, []);
    }
    expect(
      (
        await Q.updateLot(
          admin.id,
          lot.id,
          payload({ title: "Renamed after fault", titleEn: "Renamed after fault" }),
        )
      ).ok,
    ).toBe(true);
  });

  it("MAIL-02: with no page views at all, the scheduler finalizes and delivers the winner letter", async () => {
    const bidder = await makeUser();
    const lot = await newLot();
    expect((await Q.placeBid(bidder.id, lot.id, "100", null)).ok).toBe(true);
    await endNow(lot.id);
    process.env.SCHEDULER_INTERVAL_MS = "5000";
    const { startScheduler } = await import("@/lib/maison/scheduler.server");
    startScheduler();
    const deadline = Date.now() + 20_000;
    let sent = 0;
    while (Date.now() < deadline && !sent) {
      await new Promise((r) => setTimeout(r, 1000));
      sent = await count(
        `select count(*)::int n from house_letters where user_id = $1 and kind = 'win' and status = 'sent'`,
        [bidder.id],
      );
    }
    expect(sent).toBe(1);
  }, 30_000);

  it("DB-02: a user with bids cannot be hard-deleted (history is never orphaned)", async () => {
    const bidder = await makeUser();
    const lot = await newLot();
    expect((await Q.placeBid(bidder.id, lot.id, "100", null)).ok).toBe(true);
    const sql = await getSql();
    await expect(sql.query(`delete from "user" where id = $1`, [bidder.id])).rejects.toThrow();
    expect(await count(`select count(*)::int n from bids where user_id = $1`, [bidder.id])).toBe(1);
  });
});

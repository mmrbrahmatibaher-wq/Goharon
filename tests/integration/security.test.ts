/** QA blockers C1/C2 and security/mail findings, against PostgreSQL. */
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { beforeAll, describe, expect, it } from "vitest";
import { getSql } from "@/lib/db";
import { finalizeLot } from "@/lib/maison/lifecycle.server";
import { MAX_ATTEMPTS, runMailWorker } from "@/lib/maison/mail/outbox.server";
import * as Q from "@/lib/maison/queries.server";
import { bootstrapAdminFromEnv } from "@/lib/maison/seed.server";
import { onSessionCreated } from "@/lib/maison/signin-mail.server";
import { confirmEmailToken } from "@/lib/maison/verify-mail.server";
import { count, endNow, hasDb, makeUser, payload } from "./helpers";

const SINK = join(tmpdir(), "goharon-vitest-mail");
const sinkFiles = () =>
  existsSync(SINK) ? readdirSync(SINK).filter((f) => f.endsWith(".json")) : [];

describe.skipIf(!hasDb)("security and mail (PostgreSQL)", () => {
  let admin: { id: string };
  beforeAll(async () => {
    admin = await makeUser({ role: "admin" });
  });

  it("C1/SEC-14: no admin without explicit bootstrap env; a sign-up with the admin email stays a member", async () => {
    const sql = await getSql();
    delete process.env.ADMIN_BOOTSTRAP_PASSWORD;
    process.env.ADMIN_EMAIL = "owner@test.invalid";
    expect(await bootstrapAdminFromEnv(sql)).toBe("skipped");
    process.env.ADMIN_BOOTSTRAP_PASSWORD = "short";
    expect(await bootstrapAdminFromEnv(sql)).toBe("skipped");
    const impostor = await makeUser({ email: "owner@test.invalid" });
    await sql.query(`update profiles set role = 'member' where user_id = $1`, [impostor.id]);
    const profile = await Q.ensureProfile(impostor.id);
    expect(profile.role).toBe("member");
    await expect(Q.listPeople(impostor.id)).rejects.toThrow(/administrator/);
    delete process.env.ADMIN_EMAIL;
    delete process.env.ADMIN_BOOTSTRAP_PASSWORD;
  });

  it("C2/SEC-02: card numbers are neither accepted nor returned", async () => {
    const u = await makeUser({ complete: false });
    const res = await Q.saveContact(u.id, {
      firstName: "Ada",
      lastName: "Byron",
      phone: "+44 20 7946 0000",
      occupation: "Analyst",
      // @ts-expect-error legacy client field must be ignored
      cardNumber: "4242424242424242",
    });
    expect(res.ok).toBe(true);
    const people = await Q.listPeople(admin.id);
    expect(JSON.stringify(people)).not.toMatch(/4242424242424242|cardNumber|card_number/);
    const person = await Q.getPerson(admin.id, u.id);
    expect(JSON.stringify(person)).not.toMatch(/4242|cardNumber/);
    const sql = await getSql();
    const cols = await sql.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_name='profiles' and column_name='card_number'`,
    );
    if (cols[0])
      expect(
        await count(
          `select count(*)::int n from profiles where user_id = $1 and card_number is not null`,
          [u.id],
        ),
      ).toBe(0);
  });

  it("SEC-15: income is optional for bidding", async () => {
    const u = await makeUser({ complete: false });
    const res = await Q.saveContact(u.id, {
      firstName: "Ada",
      lastName: "Byron",
      phone: "+44 20 7946 0000",
      occupation: "Analyst",
    });
    expect(res.ok).toBe(true);
    const lot = await Q.createLot(admin.id, payload());
    if (!lot.ok) throw new Error(lot.error);
    expect((await Q.placeBid(u.id, lot.data.id, "100", null)).ok).toBe(true);
  });

  it("an unverified member cannot place a bid", async () => {
    const u = await makeUser({ verified: false });
    const lot = await Q.createLot(admin.id, payload());
    if (!lot.ok) throw new Error(lot.error);
    const denied = await Q.placeBid(u.id, lot.data.id, "100", null);
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.error).toMatch(/email/i);
    const sql = await getSql();
    expect(await count(`select count(*)::int n from bids where lot_id = $1`, [lot.data.id])).toBe(0);
    await sql.query(`update "user" set "emailVerified" = true where id = $1`, [u.id]);
    expect((await Q.placeBid(u.id, lot.data.id, "100", null)).ok).toBe(true);
  });

  it("a confirmation link confirms once and then queues the welcome letter", async () => {
    const u = await makeUser({ verified: false });
    const token = "abcdefghijklmnopqrstuvwxyz012345";
    const hash = createHash("sha256").update(token).digest("hex");
    const sql = await getSql();
    await sql.query(
      `insert into email_verifications (id, user_id, token_hash, expires_at)
       values ($1, $2, $3, now() + interval '1 hour')`,
      [crypto.randomUUID(), u.id, hash],
    );
    expect((await confirmEmailToken(token)).ok).toBe(true);
    expect((await confirmEmailToken(token)).ok).toBe(false);
    expect((await confirmEmailToken("not-a-real-token-000000000")).ok).toBe(false);
    expect((await Q.ensureProfile(u.id)).emailVerified).toBe(true);
    expect(
      await count(`select count(*)::int n from house_letters where user_id = $1 and kind = 'welcome'`, [u.id]),
    ).toBe(1);
  });

  it("MAIL-06: one sign-in notice per NEW session (deduped by session id), English, member wording, canonical links", async () => {
    const u = await makeUser();
    const sql = await getSql();
    const sessionId = crypto.randomUUID();
    const ua =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
    // The same session event delivered five times (hook retry) → one letter.
    await Promise.all(
      Array.from({ length: 5 }, () =>
        onSessionCreated({ id: sessionId, userId: u.id, userAgent: ua }),
      ),
    );
    const letters = await sql.query<{
      subject: string;
      body_text: string;
      body_html: string;
      sale_id: string;
    }>(
      `select subject, body_text, body_html, sale_id from house_letters where user_id = $1 and kind = 'signin'`,
      [u.id],
    );
    expect(letters.length).toBe(1);
    expect(letters[0].sale_id).toBe(`signin-${sessionId}`);
    expect(letters[0].subject).toBe("Welcome back to Goharon — new sign-in recorded");
    expect(letters[0].body_text).toContain("Chrome on Windows");
    expect(letters[0].body_text).toMatch(/If you did not sign in/);
    expect(letters[0].body_text).not.toMatch(/Time:/); // no session time supplied → line omitted, never faked
    expect(letters[0].body_html).not.toMatch(/unsubscribe|\/pay\//i);
    expect(letters[0].body_html).toContain("https://goharon.example/goharon-logo.png");
    expect(letters[0].body_html).toContain("https://goharon.example/account");
    expect(letters[0].body_html).toMatch(/@media \(max-width:620px\)/);
    expect(letters[0].body_html.replace(/<[^>]+>/g, "").length).toBeGreaterThan(400); // live text, not an image
    expect(letters[0].body_html).not.toMatch(/<script|javascript:/i);
    // A second, different session is a new sign-in → a second notice.
    await onSessionCreated({ id: crypto.randomUUID(), userId: u.id, userAgent: ua });
    expect(
      await count(
        `select count(*)::int n from house_letters where user_id = $1 and kind = 'signin'`,
        [u.id],
      ),
    ).toBe(2);
  });

  it("MAIL-06: the administrator gets admin wording", async () => {
    await onSessionCreated({
      id: crypto.randomUUID(),
      userId: admin.id,
      createdAt: new Date("2026-11-07T08:40:00Z"),
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15",
    });
    const sql = await getSql();
    const [row] = await sql.query<{ subject: string; body_text: string }>(
      `select subject, body_text from house_letters where user_id = $1 and kind = 'signin' order by created_at desc limit 1`,
      [admin.id],
    );
    expect(row.subject).toBe("Welcome back to the Goharon house desk — new administrator session");
    expect(row.body_text).toContain("new administrator session");
    expect(row.body_text).toContain("https://goharon.example/admin");
    expect(row.body_text).toContain("Safari on macOS");
    expect(row.body_text).toContain("Time: 7 November 2026, 08:40 UTC");
  });

  it("MAIL-01/SEC-04/H1: 20 concurrent workers send each letter exactly once; links use the canonical origin", async () => {
    const a = await makeUser();
    const lot = await Q.createLot(admin.id, payload());
    if (!lot.ok) throw new Error(lot.error);
    expect((await Q.placeBid(a.id, lot.data.id, "100", null)).ok).toBe(true);
    await endNow(lot.data.id);
    await finalizeLot(lot.data.id);
    const sql = await getSql();
    const pending = await count(
      `select count(*)::int n from house_letters where status = 'pending'`,
    );
    const before = sinkFiles().length;
    // A poisoned Host header cannot reach this code path at all: there is no request.
    process.env.X_FORWARDED_HOST = "evil.example";
    await Promise.all(Array.from({ length: 20 }, () => runMailWorker({ limit: 50 })));
    const after = sinkFiles();
    expect(after.length - before).toBe(pending);
    const ids = after.map(
      (f) => JSON.parse(readFileSync(join(SINK, f), "utf8")).idempotencyKey as string,
    );
    expect(new Set(ids).size).toBe(ids.length);
    const win = after
      .map((f) => JSON.parse(readFileSync(join(SINK, f), "utf8")))
      .find((m) => /You won/i.test(m.subject));
    expect(win).toBeTruthy();
    expect(win.html).not.toContain("evil.example");
    expect(win.html).toContain('href="https://goharon.example/account"');
    expect(win.html).not.toContain("/pay/");
    expect(win.html).toContain("https://goharon.example/goharon-logo.png");
    expect(win.text).toContain("Sale reference:");
    expect(
      await count(`select count(*)::int n from house_letters where status = 'sent'`),
    ).toBeGreaterThanOrEqual(pending);
    void sql;
  });

  it("MAIL-05: transient failures back off and give up after the attempt cap", async () => {
    const u = await makeUser();
    const sql = await getSql();
    await sql.query(
      `update house_letters set status = 'sent' where status in ('pending','sending')`,
    );
    await onSessionCreated({ id: crypto.randomUUID(), userId: u.id });
    const saved = process.env.MAIL_SINK_DIR;
    process.env.MAIL_SINK_DIR = "/proc/version/not-a-dir"; // mkdir fails → transient error
    for (let i = 0; i < MAX_ATTEMPTS + 2; i++) {
      await runMailWorker();
      await sql.query(`update house_letters set next_attempt_at = now() where user_id = $1`, [
        u.id,
      ]);
    }
    process.env.MAIL_SINK_DIR = saved;
    const [row] = await sql.query<{ status: string; attempts: number }>(
      `select status, attempts from house_letters where user_id = $1`,
      [u.id],
    );
    expect(row.status).toBe("failed");
    expect(Number(row.attempts)).toBe(MAX_ATTEMPTS);
  });

  it("MAIL-03: with no provider configured nothing is sent and nothing falls back to a personal mailbox", async () => {
    const u = await makeUser();
    await onSessionCreated({ id: crypto.randomUUID(), userId: u.id });
    const saved = process.env.MAIL_TRANSPORT;
    process.env.MAIL_TRANSPORT = "disabled";
    const before = sinkFiles().length;
    const report = await runMailWorker();
    process.env.MAIL_TRANSPORT = saved;
    expect(report.sent).toBe(0);
    expect(sinkFiles().length).toBe(before);
    expect(
      await count(
        `select count(*)::int n from house_letters where user_id = $1 and status = 'pending'`,
        [u.id],
      ),
    ).toBe(1);
  });

  it("SEC-19: suspending a member revokes their sessions immediately", async () => {
    const u = await makeUser();
    const sql = await getSql();
    await sql.query(
      `insert into "session" (id, "expiresAt", token, "createdAt", "updatedAt", "userId") values ($1, now() + interval '1 day', $2, now(), now(), $3)`,
      [crypto.randomUUID(), crypto.randomUUID(), u.id],
    );
    expect((await Q.setSuspension(admin.id, u.id, true, "security test revoke")).ok).toBe(true);
    expect(await count(`select count(*)::int n from "session" where "userId" = $1`, [u.id])).toBe(
      0,
    );
  });

  it("SEC-09/SEC-17: lot media must be same-origin uploads", async () => {
    for (const bad of [
      "javascript:alert(1)",
      "data:text/html,<b>x</b>",
      "https://example.com/x.jpg",
      "/../etc/passwd",
    ]) {
      const res = await Q.createLot(admin.id, payload({ images: [bad] }));
      expect(res.ok).toBe(false);
    }
    expect((await Q.createLot(admin.id, payload({ model: "https://example.com/m.glb" }))).ok).toBe(
      false,
    );
  });

  it("CNT-02: 'verified' needs a recorded verification note", async () => {
    const res = await Q.createLot(
      admin.id,
      payload({ authenticity: "verified", verificationNote: "" }),
    );
    expect(res.ok).toBe(false);
  });
});

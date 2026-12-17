/**
 * Real Better Auth flow (no mocks): a sign-up and each later sign-in create a
 * new session → exactly one sign-in notice each. Reads (getSession) and a
 * session refresh never queue mail.
 */
import { describe, expect, it } from "vitest";
import { getSql } from "@/lib/db";
import { count, hasDb } from "./helpers";

describe.skipIf(!hasDb)("sign-in notices through Better Auth (PostgreSQL)", () => {
  it("MAIL-06: new sessions notify once each; reads and refreshes never do", async () => {
    const { auth } = await import("@/lib/auth/server");
    const email = `flow-${crypto.randomUUID().slice(0, 8)}@test.invalid`;
    const password = `local-only-${crypto.randomUUID()}`;
    const ua = {
      "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36",
    };

    const signUp = await auth.api.signUpEmail({
      body: { email, password, name: "Flow Tester" },
      headers: new Headers(ua),
      asResponse: true,
    });
    expect(signUp.status).toBe(200);
    const cookie = (signUp.headers.getSetCookie?.() ?? [signUp.headers.get("set-cookie") ?? ""])
      .map((c) => c.split(";")[0])
      .join("; ");
    const sql = await getSql();
    const [user] = await sql.query<{ id: string }>(`select id from "user" where email = $1`, [
      email,
    ]);
    const signins = () =>
      count(`select count(*)::int n from house_letters where user_id = $1 and kind = 'signin'`, [
        user.id,
      ]);
    expect(await signins()).toBe(1);

    // Reads: many session checks → no new mail.
    for (let i = 0; i < 5; i++) {
      const s = await auth.api.getSession({
        headers: new Headers({ cookie, ...ua }),
        query: { disableCookieCache: true },
      });
      expect(s?.user.email).toBe(email);
    }
    expect(await signins()).toBe(1);

    // Refresh: age the session past updateAge so getSession extends it (UPDATE, not a new session).
    await sql.query(
      `update "session" set "updatedAt" = now() - interval '3 days', "expiresAt" = now() + interval '4 days' where "userId" = $1`,
      [user.id],
    );
    const [before] = await sql.query<{ e: string }>(
      `select "expiresAt"::text e from "session" where "userId" = $1`,
      [user.id],
    );
    await auth.api.getSession({
      headers: new Headers({ cookie, ...ua }),
      query: { disableCookieCache: true },
    });
    const [after] = await sql.query<{ e: string }>(
      `select "expiresAt"::text e from "session" where "userId" = $1`,
      [user.id],
    );
    expect(after.e).not.toBe(before.e); // the refresh really happened
    expect(
      await count(`select count(*)::int n from "session" where "userId" = $1`, [user.id]),
    ).toBe(1);
    expect(await signins()).toBe(1);

    // A real new sign-in → a second notice.
    const signIn = await auth.api.signInEmail({
      body: { email, password },
      headers: new Headers(ua),
      asResponse: true,
    });
    expect(signIn.status).toBe(200);
    expect(await signins()).toBe(2);
    const keys = await sql.query<{ sale_id: string }>(
      `select sale_id from house_letters where user_id = $1 and kind = 'signin'`,
      [user.id],
    );
    expect(keys.every((k) => k.sale_id.startsWith("signin-"))).toBe(true);
  });
});

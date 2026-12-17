/** QA DB-08, SEC-20, OPS-05: production misconfiguration fails closed at startup. */
import { afterEach, describe, expect, it, vi } from "vitest";

const saved = { ...process.env };
afterEach(() => {
  process.env = { ...saved };
  vi.resetModules();
});

describe("fail-closed production configuration", () => {
  it("DB-08: production without DATABASE_URL refuses the in-memory database", async () => {
    vi.resetModules();
    process.env.NODE_ENV = "production";
    delete process.env.DATABASE_URL;
    delete process.env.ALLOW_EPHEMERAL_DB;
    // Skip the module's eager boot (in a real server it rejects unhandled and
    // the process exits) so the test can assert the same refusal directly.
    const g = globalThis as { __pgBootstrapPromise__?: Promise<void> };
    g.__pgBootstrapPromise__ = Promise.resolve();
    try {
      const db = await import("@/lib/db");
      await expect(db.getSql()).rejects.toThrow(/DATABASE_URL is not set in production/);
    } finally {
      g.__pgBootstrapPromise__ = undefined;
    }
  });

  it("SEC-20: production with a database but no BETTER_AUTH_SECRET refuses to start auth", async () => {
    vi.resetModules();
    process.env.NODE_ENV = "production";
    process.env.DATABASE_URL = "postgres://nobody@127.0.0.1:1/never";
    delete process.env.BETTER_AUTH_SECRET;
    await expect(import("@/lib/auth/server")).rejects.toThrow(/BETTER_AUTH_SECRET is required/);
  });
});

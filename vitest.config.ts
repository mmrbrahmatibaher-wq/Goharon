import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "vitest/config";

/**
 * Domain tests. Unit tests need nothing. Integration tests need a disposable
 * PostgreSQL (TEST_DATABASE_URL, e.g. postgres://user@127.0.0.1:5432/goharon_test);
 * the global setup DROPS and recreates that database, so never point it at
 * real data. Without TEST_DATABASE_URL the integration suite is skipped.
 */
const testDb = process.env.TEST_DATABASE_URL ?? "";
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["tests/**/*.test.ts"],
    globalSetup: ["tests/global-setup.ts"],
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 120_000,
    env: {
      NODE_ENV: "test",
      DATABASE_URL: testDb,
      MAIL_TRANSPORT: "sink",
      MAIL_SINK_DIR: join(tmpdir(), "goharon-vitest-mail"),
      MAIL_FROM: "Goharon <house@goharon.example>",
      PUBLIC_ORIGIN: "https://goharon.example",
      CRON_SECRET: "test-cron-secret-0123456789",
      AUTH_RATE_LIMIT: "off",
    },
  },
});

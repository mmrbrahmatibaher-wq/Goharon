#!/usr/bin/env node
/**
 * Guarded runner for migrations/manual/purge_card_numbers.sql (QA SEC-01 / C2).
 * DESTRUCTIVE: nulls and drops profiles.card_number. Never run by build/deploy.
 *
 * Usage (local copy):
 *   node scripts/purge-card-numbers.mjs --url postgres://.../goharon_copy --confirm goharon_copy
 * Usage (production, only after docs/REMEDIATION.md §2 steps 1–3 incl. a verified backup):
 *   node scripts/purge-card-numbers.mjs --url "$DATABASE_URL" --confirm <dbname> --remote --backup-ref <id>
 *
 * Guards: the URL must be given explicitly (DATABASE_URL is not read); --confirm must
 * equal the database name; a non-local host additionally needs --remote and
 * --backup-ref; --dry-run only reports counts. Never prints card values or the URL.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const flag = (name) => args.includes(`--${name}`);
const fail = (msg) => {
  console.error(`[purge] refused: ${msg}`);
  process.exit(2);
};

const url = opt("url");
if (!url) fail("pass --url explicitly (DATABASE_URL is deliberately ignored).");
let parsed;
try {
  parsed = new URL(url);
} catch {
  fail("--url is not a valid connection URL.");
}
const dbName = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
const host = parsed.hostname;
const local =
  ["127.0.0.1", "localhost", "::1", "[::1]"].includes(host) || parsed.searchParams.has("host");
if (opt("confirm") !== dbName) fail(`--confirm must equal the database name in --url.`);
if (!local && !(flag("remote") && opt("backup-ref")))
  fail(
    "non-local database: add --remote and --backup-ref <verified backup id> (see docs/REMEDIATION.md).",
  );
const dryRun = flag("dry-run");

const sql = readFileSync(
  join(
    dirname(fileURLToPath(import.meta.url)),
    "..",
    "migrations",
    "manual",
    "purge_card_numbers.sql",
  ),
  "utf8",
);
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  const col = await client.query(
    "select 1 from information_schema.columns where table_schema = current_schema() and table_name = 'profiles' and column_name = 'card_number'",
  );
  if (!col.rowCount) {
    console.log(`[purge] ${dbName}: profiles.card_number already absent — nothing to do.`);
  } else {
    const before = await client.query(
      "select count(*)::int as n from profiles where card_number is not null and card_number <> ''",
    );
    console.log(
      `[purge] ${dbName}: profiles with a stored card number before = ${before.rows[0].n}`,
    );
    if (dryRun) {
      console.log("[purge] --dry-run: no changes made.");
    } else {
      await client.query(sql);
      const after = await client.query(
        "select count(*)::int as n from information_schema.columns where table_schema = current_schema() and table_name = 'profiles' and column_name = 'card_number'",
      );
      console.log(
        `[purge] ${dbName}: column present after = ${after.rows[0].n} (0 = dropped). Next: VACUUM (FULL) profiles; then expire PITR/backup history per REMEDIATION.md.`,
      );
    }
  }
} finally {
  await client.end();
}

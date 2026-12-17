/**
 * Local restore drill (QA DB-07). Applies the migrations to a throwaway
 * PGLite, writes one audit row, dumps the data directory, loads it into a
 * second database, and checks the row survived.
 *
 * Neon point-in-time restore still has to be switched on in the Neon console
 * (history retention ≥ 7 days). This script is the logical-dump proof we can
 * run without that project.
 */
import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const files = (await readdir("migrations")).filter((name) => name.endsWith(".sql")).sort();

async function apply(db) {
  for (const name of files) {
    const sql = await readFile(`migrations/${name}`, "utf8");
    await db.exec(sql);
  }
}

const source = new PGlite();
await source.waitReady;
await apply(source);
await source.exec(
  `insert into audit_log (id, actor_id, action, detail) values ('restore-drill', 'drill', 'restore.drill', 'round trip')`,
);
const dump = await source.dumpDataDir();
const restored = new PGlite({ loadDataDir: dump });
await restored.waitReady;
const rows = await restored.query(`select detail from audit_log where id = 'restore-drill'`);
const detail = rows.rows[0]?.detail;
if (detail !== "round trip") {
  console.error("restore drill failed", rows.rows);
  process.exit(1);
}
const tables = await restored.query(
  `select count(*)::int as n from information_schema.tables where table_schema = 'public'`,
);
console.log(`restore drill ok: audit row survived, ${tables.rows[0].n} public tables`);
await source.close();
await restored.close();

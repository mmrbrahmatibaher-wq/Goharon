#!/usr/bin/env node
/**
 * PGLite loads pglite.data / pglite.wasm / initdb.wasm next to its bundled
 * module (`new URL("./pglite.data", import.meta.url)`). Nitro emits that
 * module into the Vercel function's `_libs/` folder but does not copy the
 * sidecar files, so a published app throws
 * ENOENT /var/task/_libs/pglite.data. Copy them into the function output
 * after `vite build` so the deploy contains them.
 */
import { copyFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dest = join(root, ".vercel/output/functions/__server.func/_libs");
const src = join(root, "node_modules/@electric-sql/pglite/dist");

if (!existsSync(dest)) {
  console.warn("[pglite] server function output missing; skip asset copy");
  process.exit(0);
}

for (const name of ["pglite.data", "pglite.wasm", "initdb.wasm"]) {
  const from = join(src, name);
  if (!existsSync(from)) {
    console.error(`[pglite] missing ${from}`);
    process.exit(1);
  }
  copyFileSync(from, join(dest, name));
  console.log(`[pglite] bundled ${name}`);
}

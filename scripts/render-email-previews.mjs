#!/usr/bin/env node
/**
 * Writes sample emails (HTML + text) for design review — no sending.
 *   node scripts/render-email-previews.mjs <out-dir> [origin]
 * Uses fictional names and addresses only.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { forfeitLetter, signInLetter, verifyLetter, winnerLetter } from "../src/lib/maison/mail/templates.ts";

const out = process.argv[2] ?? "email-previews";
const origin = process.argv[3] ?? "http://localhost:8080";
mkdirSync(out, { recursive: true });
const at = new Date("2026-11-07T08:40:45Z");
const samples = {
  "signin-member": signInLetter({
    firstName: "Sara",
    email: "sara@example.com",
    role: "member",
    origin,
    signedInAt: at,
    deviceSummary: "Safari on iOS",
  }),
  "signin-admin": signInLetter({
    firstName: "Desk",
    email: "desk@example.com",
    role: "admin",
    origin,
    signedInAt: at,
    deviceSummary: "Chrome on macOS",
  }),
  "signin-member-no-details": signInLetter({
    firstName: "Sara",
    email: "sara@example.com",
    role: "member",
    origin,
  }),
  "auction-won": winnerLetter({
    firstName: "Sara",
    email: "sara@example.com",
    title: "Sapphire and diamond ring (example)",
    lotNo: "GH-204118",
    amountText: "$12,400",
    saleId: "sale-example-0042",
    origin,
    brand: "cartier",
  }),
  "award-released": forfeitLetter({
    firstName: "Sara",
    title: "Cartier LOVE Classic Bracelet (example)",
    lotNo: "GH-3001",
    amountText: "$8,000",
    origin,
    brand: "cartier",
  }),
  "confirm-email": verifyLetter({
    firstName: "Sara",
    origin,
    link: `${origin}/verify-email?token=example-one-time-token`,
    hours: 24,
  }),
};
for (const [name, letter] of Object.entries(samples)) {
  writeFileSync(join(out, `${name}.html`), letter.html);
  writeFileSync(join(out, `${name}.txt`), `Subject: ${letter.subject}\n\n${letter.text}\n`);
}
console.log(`wrote ${Object.keys(samples).length} previews to ${out}`);

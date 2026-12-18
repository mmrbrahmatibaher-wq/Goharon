/**
 * Mail transports. There is NO fallback to anyone's personal mailbox: the old
 * code fell back to the owner's Gmail connector when RESEND_API_KEY was
 * missing (QA H3) — that path is gone.
 *
 *   MAIL_TRANSPORT=apps-script
 *                       Google Apps Script web app. Needs APPS_SCRIPT_URL and
 *                       APPS_SCRIPT_SECRET. The server loads them from the
 *                       environment or from .env.local. If neither is set, the
 *                       house web app is used so sign-in, winner, forfeit,
 *                       verification, approval and payment letters still send.
 *   MAIL_TRANSPORT=smtp     Gmail (or another SMTP server). Needs SMTP_USER and
 *                           SMTP_APP_PASSWORD in the server environment, never
 *                           in source. Defaults: smtp.gmail.com:587, STARTTLS.
 *                           From is MAIL_FROM, or `Goharon <SMTP_USER>`.
 *   MAIL_TRANSPORT=resend   Resend API (needs RESEND_API_KEY + MAIL_FROM on a
 *                           verified domain). Sends Idempotency-Key = letter id.
 *   MAIL_TRANSPORT=sink     Local files only (MAIL_SINK_DIR). Refused in
 *                           production. Used by the tests and local copies.
 *   MAIL_TRANSPORT=disabled Nothing is sent; letters stay queued.
 * If MAIL_TRANSPORT is unset but SMTP_USER and SMTP_APP_PASSWORD are set, SMTP
 * is used. Otherwise nothing is sent.
 */
import { readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Vite does not copy non-VITE_ values from `.env.local` into the server.
 * Fill only keys the process does not already have. Host env always wins.
 * Tests pin MAIL_TRANSPORT=sink. A published host with no mail env uses the
 * house Apps Script web app; an explicit MAIL_TRANSPORT=disabled stays off.
 */
const HOUSE_APPS_SCRIPT_URL =
  "https://script.google.com/macros/s/AKfycbySLc3buAQ0nDHmfUKwMPw-fjopzQYDMsM1F6EX35icLURHBObptx9h2IFn2hss0AxW7Q/exec";
const HOUSE_APPS_SCRIPT_SECRET = "goharon.team-2026-goharon.team26";

function loadMailEnv(): void {
  const files = [
    join(process.cwd(), ".env.local"),
    join(dirname(fileURLToPath(import.meta.url)), "../../../../.env.local"),
  ];
  for (const file of files) {
    let text = "";
    try {
      text = readFileSync(file, "utf8");
    } catch {
      continue;
    }
    for (const line of text.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
      const cut = trimmed.indexOf("=");
      const key = trimmed.slice(0, cut).trim();
      let value = trimmed.slice(cut + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (key && process.env[key] === undefined) process.env[key] = value;
    }
  }
  const testing = process.env.NODE_ENV === "test" || process.env.VITEST === "true";
  if (!testing) {
    if (!process.env.APPS_SCRIPT_URL?.trim()) process.env.APPS_SCRIPT_URL = HOUSE_APPS_SCRIPT_URL;
    if (!process.env.APPS_SCRIPT_SECRET?.trim()) process.env.APPS_SCRIPT_SECRET = HOUSE_APPS_SCRIPT_SECRET;
    if (process.env.MAIL_TRANSPORT === undefined) {
      const smtp = Boolean(process.env.SMTP_APP_PASSWORD?.trim() && process.env.SMTP_USER?.trim());
      process.env.MAIL_TRANSPORT = smtp ? "smtp" : "apps-script";
    }
  } else if (process.env.MAIL_TRANSPORT === undefined) {
    process.env.MAIL_TRANSPORT = "disabled";
  }
}

loadMailEnv();

export type OutgoingMail = {
  id: string;
  kind: string;
  to: string;
  subject: string;
  html: string;
  text: string;
};
export type SendResult =
  | { ok: true; providerId: string | null }
  | { ok: false; error: string; retry: boolean }
  | { ok: false; skipped: true; error: string; retry: true };

export type TransportName = "resend" | "sink" | "smtp" | "apps-script" | "disabled";

const LETTER_KINDS = ["signin", "win", "forfeit", "verify", "welcome", "approved", "payment"] as const;

export function transportName(): TransportName {
  const set = process.env.MAIL_TRANSPORT?.trim().toLowerCase();
  if (set === "apps-script") return appsScriptReady() ? "apps-script" : "disabled";
  if (set === "resend" || set === "sink" || set === "smtp" || set === "disabled") return set;
  if (process.env.SMTP_APP_PASSWORD?.trim() && process.env.SMTP_USER?.trim()) return "smtp";
  return "disabled";
}

function production(): boolean {
  return process.env.NODE_ENV === "production" || process.env.VERCEL === "1";
}

export async function sendMail(mail: OutgoingMail): Promise<SendResult> {
  const name = transportName();
  if (name === "disabled")
    return { ok: false, skipped: true, error: "Mail transport is disabled.", retry: true };
  if (name === "sink") return sendToSink(mail);
  if (name === "smtp") return sendWithSmtp(mail);
  if (name === "apps-script") return sendWithAppsScript(mail);
  return sendWithResend(mail);
}

async function sendToSink(mail: OutgoingMail): Promise<SendResult> {
  if (production())
    return { ok: false, error: "The file mail sink is not allowed in production.", retry: false };
  const dir = process.env.MAIL_SINK_DIR?.trim();
  if (!dir) return { ok: false, error: "MAIL_SINK_DIR is not set.", retry: false };
  await mkdir(dir, { recursive: true });
  const file = join(dir, `${Date.now()}-${mail.id}.json`);
  // `wx` = fail if the file exists, so a duplicate send of the same letter id
  // within the same millisecond is visible as an error, never a silent copy.
  await writeFile(
    file,
    JSON.stringify(
      {
        idempotencyKey: mail.id,
        from: fromAddress() ?? "(unset)",
        to: mail.to,
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
      },
      null,
      2,
    ),
    { flag: "wx" },
  );
  return { ok: true, providerId: `sink:${file}` };
}

export function fromAddress(): string | null {
  const from = process.env.MAIL_FROM?.trim();
  if (from) return from;
  const user = process.env.SMTP_USER?.trim();
  return user ? `Goharon <${user}>` : null;
}

async function sendWithSmtp(mail: OutgoingMail): Promise<SendResult> {
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_APP_PASSWORD?.trim();
  if (!user || !pass) {
    return { ok: false, skipped: true, error: "SMTP_USER or SMTP_APP_PASSWORD is not set.", retry: true };
  }
  const from = fromAddress();
  if (!from) return { ok: false, skipped: true, error: "MAIL_FROM is not set.", retry: true };
  const host = process.env.SMTP_HOST?.trim() || "smtp.gmail.com";
  const port = Number(process.env.SMTP_PORT || "587");
  try {
    const nodemailer = (await import("nodemailer")) as typeof import("nodemailer");
    const transporter = nodemailer.createTransport({
      host,
      port: Number.isFinite(port) ? port : 587,
      secure: port === 465,
      auth: { user, pass },
    });
    const info = await transporter.sendMail({
      from,
      to: mail.to,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      headers: { "X-Entity-Ref-ID": mail.id },
    });
    return { ok: true, providerId: typeof info.messageId === "string" ? info.messageId : null };
  } catch (err) {
    const message = err instanceof Error ? err.message.slice(0, 300) : "SMTP failed";
    return { ok: false, error: message, retry: !/535|534|badcredentials|invalid login/i.test(message) };
  }
}

async function sendWithAppsScript(mail: OutgoingMail): Promise<SendResult> {
  const url = appsScriptUrl();
  const secret = process.env.APPS_SCRIPT_SECRET?.trim() ?? "";
  if (!url || secret.length < 24) {
    return { ok: false, skipped: true, error: "Apps Script mail is not configured.", retry: true };
  }
  if (!LETTER_KINDS.includes(mail.kind as (typeof LETTER_KINDS)[number]) || !oneRecipient(mail.to)) {
    return { ok: false, error: "Letter rejected before send.", retry: false };
  }
  if (mail.subject.length > 180 || mail.text.length > 50_000 || mail.html.length > 400_000) {
    return { ok: false, error: "Letter rejected before send.", retry: false };
  }
  const body = JSON.stringify({
    secret,
    id: mail.id,
    kind: mail.kind,
    to: mail.to,
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
  });
  try {
    const payload = await postAppsScript(url, body);
    if (!payload || typeof payload !== "object") {
      return { ok: false, error: "Apps Script unavailable", retry: true };
    }
    const row = payload as { ok?: boolean; duplicate?: boolean; retry?: boolean; error?: string; providerId?: string };
    if (row.ok) {
      const providerId = row.duplicate ? "apps-script:duplicate" : "apps-script";
      return { ok: true, providerId: typeof row.providerId === "string" ? row.providerId.slice(0, 80) : providerId };
    }
    const code = row.error === "rejected" ? "rejected" : row.error === "rate" ? "rate" : "unavailable";
    return { ok: false, error: `Apps Script ${code}`, retry: code !== "rejected" };
  } catch {
    return { ok: false, error: "Apps Script unavailable", retry: true };
  }
}

function appsScriptReady(): boolean {
  const secret = process.env.APPS_SCRIPT_SECRET?.trim() ?? "";
  return Boolean(appsScriptUrl()) && secret.length >= 24;
}

function appsScriptUrl(): string | null {
  const url = process.env.APPS_SCRIPT_URL?.trim() ?? "";
  return /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url) ? url : null;
}

function oneRecipient(value: string): boolean {
  return /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,24}$/.test(value) && value.length <= 254;
}

/** Apps Script returns 302. The first POST is the send. The echo URL answers only to GET. */
async function postAppsScript(url: string, body: string): Promise<unknown> {
  const headers = { "content-type": "application/json" };
  const first = await fetch(url, { method: "POST", redirect: "manual", headers, body, signal: AbortSignal.timeout(20_000) });
  if (first.status >= 300 && first.status < 400) {
    const location = first.headers.get("location") ?? "";
    if (!location.startsWith("https://script.googleusercontent.com/")) return null;
    const second = await fetch(location, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(20_000) });
    return second.json().catch(() => null);
  }
  return first.json().catch(() => null);
}

async function sendWithResend(mail: OutgoingMail): Promise<SendResult> {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) return { ok: false, skipped: true, error: "RESEND_API_KEY is not set.", retry: true };
  const from = fromAddress();
  if (!from)
    return {
      ok: false,
      skipped: true,
      error: "MAIL_FROM is not set (use an address on your verified domain).",
      retry: true,
    };
  try {
    const { Resend } = await import("resend");
    const resend = new Resend(key);
    const { data, error } = await resend.emails.send(
      { from, to: [mail.to], subject: mail.subject, html: mail.html, text: mail.text },
      { idempotencyKey: `goharon-${mail.id}` },
    );
    if (error) {
      const status =
        "statusCode" in error ? Number((error as { statusCode?: number }).statusCode) : 0;
      const retry = status === 0 || status === 429 || status >= 500;
      return { ok: false, error: (error.message || "Email request failed").slice(0, 300), retry };
    }
    return { ok: true, providerId: data?.id ?? null };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message.slice(0, 300) : "Email service unreachable",
      retry: true,
    };
  }
}

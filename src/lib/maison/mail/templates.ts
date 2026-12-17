/**
 * English transactional emails: sign-in notice (member / administrator) and
 * auction won. Live-text, responsive, table-based HTML plus a plain-text part.
 * Pure aside from reading the three public brand images once so the logo, the
 * QR code and the mail mark travel inside the message (email clients often
 * block remote images). Every link still uses the canonical origin passed in
 * (QA SEC-04 / H1), and that URL is kept on data-asset for the live site.
 *
 * Visual design: Canva hand-off in docs/email-design/. Copy follows
 * copy/signin.json and copy/winner.json. The body stays real text.
 * Images are ordinary https URLs on the public site. Gmail strips data: URIs,
 * which is why a logo pasted into the HTML never appeared.
 * No postal address, no invented company name, no unsubscribe link: these are
 * transactional security/result notices and the owner has not supplied them.
 */

export type Letter = { subject: string; text: string; html: string };

export const THEME = {
  brand: "Goharon",
  tagline: "Fine Jewelry Auctions",
  logoPath: "/goharon-logo.png",
  logoWidth: 180,
  qrPath: "/goharon-qr.png",
  mailIconPath: "/email-mark.png",
  houseMail: "mailto:goharon.team@gmail.com",
  maxWidth: 600,
  ivory: "#f7f4ee",
  card: "#ffffff",
  ink: "#171714",
  muted: "#6f6a60",
  line: "#e4dccb",
  gold: "#b49a62",
  ctaBg: "#171714",
  ctaText: "#ffffff",
  heading: "'Bodoni Moda',Georgia,'Times New Roman',serif",
  body: "Outfit,Helvetica,Arial,sans-serif",
  mobileBreakpoint: 620,
  dark: { page: "#121110", card: "#1d1b18", ink: "#efe9df", muted: "#b9b0a1" },
} as const;

const BRAND = THEME.brand;
/** Published house. Gmail can fetch these; it cannot fetch localhost or data: URIs. */
const PUBLIC_ASSETS = "https://goharon.grok.me";
/** The address printed and encoded for the footer word and the QR. */
const HOUSE_SITE = "https://goharon.grok.me";

function assetBase(origin: string): string {
  try {
    const url = new URL(origin);
    if (url.protocol === "https:" && !/^(localhost|127\.0\.0\.1)$/i.test(url.hostname)) return url.origin;
  } catch {
    /* use the published house */
  }
  return PUBLIC_ASSETS;
}

export function esc(value: string): string {
  return value
    .replace(/&/g, "\u0026amp;")
    .replace(/</g, "\u0026lt;")
    .replace(/>/g, "\u0026gt;")
    .replace(/"/g, "\u0026quot;")
    .replace(/'/g, "\u0026#39;");
}

type Layout = {
  origin: string;
  title: string;
  preheader: string;
  heading: string;
  greeting: string;
  paragraphs: string[];
  details?: { title: string; rows: { label: string; value: string }[] };
  cta: { label: string; href: string };
  notice?: string;
  footerNote: string;
  kind: "signin" | "win" | "forfeit" | "verify" | "approved" | "payment";
  brand?: { name: string; src: string };
  code?: string;
  codeHref?: string;
};

function layout(input: Layout): string {
  const t = THEME;
  const base = assetBase(input.origin);
  const logo = `${base}${t.logoPath}`;
  const qr = `${base}${t.qrPath}`;
  const mailIcon = `${base}${t.mailIconPath}`;
  const paragraphs = input.paragraphs
    .map(
      (html) =>
        `<p style="margin:0 0 14px;font-family:Georgia,'Times New Roman',serif;font-size:16px;line-height:1.6;color:${t.ink};text-align:center;">${html}</p>`,
    )
    .join("");
  const session =
    input.kind === "signin" && input.details?.rows.length
      ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 22px;border:1px solid ${t.ink};">
          <tr>
            <td width="50%" valign="top" style="padding:16px 14px;border-right:1px solid ${t.line};font-family:Georgia,'Times New Roman',serif;font-size:13px;line-height:1.65;color:${t.ink};">
              <div style="font-weight:bold;text-align:center;padding-bottom:8px;">${esc(input.details.title)}</div>
              ${input.details.rows.map((r) => `<div>• ${esc(r.label)}: ${esc(r.value)}</div>`).join("")}
            </td>
            <td width="50%" valign="top" style="padding:16px 14px;font-family:Georgia,'Times New Roman',serif;font-size:14px;line-height:1.6;color:${t.ink};text-align:center;">
              ${esc(input.notice ?? "")}
            </td>
          </tr>
        </table>`
      : "";
  const resultBox =
    (input.kind === "win" || input.kind === "forfeit" || input.kind === "payment") && input.details?.rows.length
      ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 22px;">
          <tr><td style="border:1px solid ${t.ink};border-radius:18px;padding:18px 16px;text-align:center;font-family:Georgia,'Times New Roman',serif;font-size:15px;line-height:1.7;color:${t.ink};">
            ${input.details.rows.map((r) => `<div>${esc(r.label)}: ${esc(r.value)}</div>`).join("")}
            ${
              input.brand
                ? `<div style="margin-top:14px;"><img src="${esc(input.brand.src)}" alt="${esc(input.brand.name)}" width="220" style="display:inline-block;width:220px;max-width:80%;height:auto;border:0;background:#ffffff;"></div>
                   <div style="margin-top:6px;letter-spacing:.08em;">${esc(input.brand.name)}</div>`
                : ""
            }
          </td></tr>
        </table>`
      : "";
  const desk =
    input.kind === "signin"
      ? `<p style="margin:18px 0 6px;font-family:Georgia,'Times New Roman',serif;font-size:22px;line-height:1.3;text-align:center;color:${t.ink};">Bauer Bodoni</p>
         <p style="margin:0 0 18px;font-family:Georgia,'Times New Roman',serif;font-size:14px;line-height:1.6;text-align:center;color:${t.ink};">Welcome back to the house desk. A new administrator session was opened. Review active sessions from the desk if this was unexpected.</p>`
      : "";
  const legal =
    input.kind === "win"
      ? `<p style="margin:0 0 8px;font-family:Georgia,'Times New Roman',serif;font-size:13px;line-height:1.6;text-align:center;color:${t.ink};">${esc(input.notice ?? "")}</p>
         <p style="margin:0 0 16px;font-family:Georgia,'Times New Roman',serif;font-size:12px;letter-spacing:.14em;text-align:center;color:${t.ink};">VIEW AUCTION RESULTS</p>`
      : "";
  const codeBox = input.code
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 22px;">
        <tr><td align="center" style="background:#f4f1ea;padding:22px 12px;">
          <div style="font-family:Georgia,'Times New Roman',serif;font-size:12px;letter-spacing:.22em;text-transform:uppercase;color:#6f6a60;">Password code</div>
          <a href="${esc(input.codeHref || input.origin)}" style="display:inline-block;margin-top:14px;font-family:Georgia,'Times New Roman',serif;font-size:36px;line-height:1;letter-spacing:.38em;font-weight:bold;color:#171714;text-decoration:none;">${esc(input.code)}</a>
          <div style="margin-top:12px;font-family:Georgia,'Times New Roman',serif;font-size:12px;line-height:1.5;color:#6f6a60;">Tap the code. It opens Goharon and copies the digits.</div>
        </td></tr>
      </table>`
    : "";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(input.title)}</title>
<style>@media (max-width:620px){ .gh-wrap{width:100% !important;} }</style>
</head>
<body style="margin:0;padding:0;background:#ffffff;font-family:Georgia,'Times New Roman',serif;color:${t.ink};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;font-size:1px;line-height:1px;">${esc(input.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#ffffff;">
  <tr><td align="center" style="padding:28px 16px 40px;">
    <table role="presentation" class="gh-wrap" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">
      <tr><td align="center" style="padding:12px 24px 8px;">
        <a href="${esc(input.origin)}/" style="text-decoration:none;color:${t.ink};">
          <img src="${esc(logo)}" alt="${BRAND}" width="${t.logoWidth}" style="display:block;width:${t.logoWidth}px;max-width:70%;height:auto;border:0;background:#ffffff;">
        </a>
      </td></tr>
      <tr><td align="center" style="padding:0 28px 18px;font-family:Georgia,'Times New Roman',serif;font-size:11px;line-height:1.5;color:#666;">
        ${esc(input.preheader)}
      </td></tr>
      <tr><td align="center" style="padding:8px 24px 8px;font-family:Georgia,'Times New Roman',serif;font-size:32px;line-height:1.25;color:${t.ink};">
        ${esc(input.heading)}
      </td></tr>
      <tr><td align="center" style="padding:8px 32px 0;">
        <p style="margin:0 0 10px;font-family:Georgia,'Times New Roman',serif;font-size:16px;line-height:1.5;color:${t.ink};">${esc(input.greeting)}</p>
        ${paragraphs}
        ${codeBox}
        ${session}
        ${resultBox}
        ${desk}
        ${legal}
      </td></tr>
      <tr><td align="center" style="padding:8px 20px 28px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
          <td align="center" style="border:1px solid ${t.ink};border-radius:28px;">
            <a href="${esc(input.cta.href)}" style="display:inline-block;padding:12px 22px;font-family:Georgia,'Times New Roman',serif;font-size:13px;letter-spacing:.12em;text-transform:uppercase;color:${t.ink};text-decoration:none;">
              ${
                input.kind === "signin"
                  ? `<img src="${esc(logo)}" alt="" width="96" style="display:inline-block;vertical-align:middle;width:96px;height:auto;border:0;margin-right:8px;background:#ffffff;">`
                  : ""
              }<span style="display:inline-block;vertical-align:middle;">${esc(input.cta.label)}</span>
            </a>
          </td>
        </tr></table>
      </td></tr>
      <tr><td align="center" style="padding:4px 20px 12px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
          <td style="padding-right:28px;">
            <a href="${HOUSE_SITE}/" style="text-decoration:none;color:${t.ink};">
              <img src="${esc(qr)}" alt="Goharon QR" width="84" height="84" style="display:block;width:84px;height:84px;border:0;">
            </a>
          </td>
          <td style="padding:8px 4px;">
            <a href="${HOUSE_SITE}/" style="font-family:Georgia,'Times New Roman',serif;font-size:22px;letter-spacing:.16em;text-transform:lowercase;color:${t.ink};text-decoration:underline;">goharon</a>
          </td>
        </tr></table>
      </td></tr>
      <tr><td align="center" style="padding:18px 20px 8px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
          <td style="padding-right:10px;">
            <a href="${t.houseMail}" style="text-decoration:none;color:${t.ink};">
              <img src="${esc(mailIcon)}" alt="" width="42" height="32" style="display:block;width:42px;height:32px;border:0;">
            </a>
          </td>
          <td style="font-family:Georgia,'Times New Roman',serif;font-size:14px;line-height:1.4;color:${t.ink};">
            <a href="${t.houseMail}" style="color:${t.ink};text-decoration:none;">goharon.team@gmail.com</a>
          </td>
        </tr></table>
      </td></tr>
      <tr><td align="center" style="padding:0 24px 8px;font-family:Georgia,'Times New Roman',serif;font-size:11px;line-height:1.5;color:#888;">
        ${esc(input.footerNote)}
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}

function footerText(origin: string): string {
  return `${BRAND} · ${THEME.tagline} · ${origin}`;
}

/** Short, non-identifying device summary ("Chrome on Windows"), or null when unknown. */
export function describeDevice(userAgent: string | null | undefined): string | null {
  const ua = String(userAgent ?? "").trim();
  if (!ua) return null;
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Chrome\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : /curl|node|undici|python/i.test(ua)
              ? "Command-line client"
              : null;
  const os = /Windows/.test(ua)
    ? "Windows"
    : /iPhone|iPad/.test(ua)
      ? "iOS"
      : /Android/.test(ua)
        ? "Android"
        : /Mac OS X|Macintosh/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : null;
  if (browser && os) return `${browser} on ${os}`;
  return browser ?? (os ? `Browser on ${os}` : null);
}

/** "7 November 2026, 08:40 UTC" — the server does not know the reader's zone, so it says UTC. */
export function formatUtc(at: Date): string {
  const months = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];
  const hh = String(at.getUTCHours()).padStart(2, "0");
  const mm = String(at.getUTCMinutes()).padStart(2, "0");
  return `${at.getUTCDate()} ${months[at.getUTCMonth()]} ${at.getUTCFullYear()}, ${hh}:${mm} UTC`;
}

/**
 * Sign-in notice. Sent once per NEW authenticated session
 * (dedupe key signin-<sessionId>); never for a session refresh, token refresh
 * or a read. Time/Device lines appear only when the session provides them.
 */
export function signInLetter(input: {
  firstName: string;
  email: string;
  role: "admin" | "member";
  origin: string;
  signedInAt?: Date | null;
  deviceSummary?: string | null;
}): Letter {
  const o = input.origin;
  const name = input.firstName.trim() || "there";
  const admin = input.role === "admin";
  const rows: { label: string; value: string }[] = [];
  if (input.signedInAt && !Number.isNaN(input.signedInAt.getTime()))
    rows.push({ label: "Time", value: formatUtc(input.signedInAt) });
  if (input.deviceSummary) rows.push({ label: "Device", value: input.deviceSummary });
  const security = `${o}/account#security`;
  const v = admin
    ? {
        subject: `Welcome back to the ${BRAND} house desk — new administrator session`,
        preheader: "A new administrator session was opened on the house desk.",
        heading: "Welcome back to the house desk",
        intro: `A new administrator session was opened on your ${BRAND} house desk account.`,
        unexpected:
          "If this was unexpected, change the password and sign out other sessions from your account page, then review the audit log on the desk.",
        cta: { label: "Open your account", href: `${o}/admin` },
        footerNote: "Sent because a new administrator session was recorded for this address.",
      }
    : {
        subject: `Welcome back to ${BRAND} — new sign-in recorded`,
        preheader: `Welcome back to ${BRAND}. A new sign-in was recorded on your account.`,
        heading: "Welcome back",
        intro: `You successfully signed in to your ${BRAND} account.`,
        unexpected:
          "If you did not sign in, secure your account from your authenticated account page: change your password and sign out other sessions.",
        cta: { label: "Open your account", href: `${o}/account` },
        footerNote: "Sent because a new sign-in was recorded for this address.",
      };
  const text = [
    v.heading,
    "",
    `Hello ${name},`,
    "",
    v.intro,
    ...(rows.length ? ["", "Session details:", ...rows.map((r) => `• ${r.label}: ${r.value}`)] : []),
    "",
    "If this was you, no action is needed.",
    `${v.unexpected} ${admin ? `${o}/account#security` : security}`,
    "",
    `${v.cta.label}: ${v.cta.href}`,
    "",
    v.footerNote,
    footerText(o),
  ].join("\n");
  const html = layout({
    origin: o,
    title: v.heading,
    preheader: v.preheader,
    heading: v.heading,
    greeting: `Hello ${name},`,
    paragraphs: [esc(v.intro)],
    details: rows.length ? { title: "Session details", rows } : undefined,
    cta: v.cta,
    notice:
      "If this was you, no action is required. If you did not initiate this login, please secure your account immediately via your authenticated dashboard.",
    footerNote: v.footerNote,
    kind: "signin",
  });
  return { subject: v.subject, text, html };
}

/**
 * Auction won. Built only from the finalized, unique sale result. The button
 * opens the account page on the canonical origin; the email carries no payment
 * link and asks for no card data.
 */
export function winnerLetter(input: {
  firstName: string;
  email: string;
  title: string;
  lotNo: string;
  amountText: string;
  saleId: string;
  origin: string;
  brand?: string | null;
}): Letter {
  const o = input.origin;
  const name = input.firstName.trim() || "Bidder";
  const lotLabel = (() => {
    const raw = input.lotNo.trim();
    if (!raw) return input.title;
    if (/^lot\b/i.test(raw)) return `${raw} — ${input.title}`;
    return `Lot ${raw} — ${input.title}`;
  })();
  const subject = `You won ${lotLabel}`;
  const cta = { label: "View auction results", href: `${o}/account` };
  const brand = publicBrand(o, input.brand);
  const rows = [
    { label: "Lot", value: lotLabel },
    { label: "Hammer price", value: input.amountText },
    { label: "Sale reference", value: input.saleId },
    ...(brand ? [{ label: "Brand", value: brand.name }] : []),
  ];
  const text = [
    "Congratulations",
    "",
    `Dear ${name},`,
    "",
    "You are the confirmed winner of this finalized auction.",
    "",
    ...rows.map((r) => `${r.label}: ${r.value}`),
    "",
    "This result is unique and final for this sale.",
    "View the sale record and next steps in your authenticated account.",
    `${cta.label}: ${cta.href}`,
    "",
    "We never ask for card numbers by email.",
    "",
    "Sent because you won this finalized lot.",
    footerText(o),
  ].join("\n");
  const html = layout({
    origin: o,
    title: "Congratulations",
    preheader: `You won ${lotLabel}. View the finalized result in your account.`,
    heading: "Congratulations",
    greeting: `Dear ${name},`,
    paragraphs: [esc("You are the confirmed winner of this finalized auction.")],
    details: { title: "Result", rows },
    cta,
    notice:
      "This result is unique and final for this sale. You may view the full sale record and your next steps by logging into your authenticated account. We never ask for credit card numbers or sensitive payment details via email.",
    footerNote: "Sent because you won this finalized lot.",
    kind: "win",
    brand,
  });
  return { subject, text, html };
}

/**
 * Sent when the 48-hour payment window closes unpaid. The piece leaves the
 * winner's cart in the same step. One letter per lot (dedupe forfeit-<lotId>).
 */
export function forfeitLetter(input: {
  firstName: string;
  title: string;
  lotNo: string;
  amountText: string;
  origin: string;
  brand?: string | null;
}): Letter {
  const o = input.origin;
  const name = input.firstName.trim() || "Bidder";
  const lotLabel = (() => {
    const raw = input.lotNo.trim();
    if (!raw) return input.title;
    if (/^lot\b/i.test(raw)) return `${raw} — ${input.title}`;
    return `Lot ${raw} — ${input.title}`;
  })();
  const brand = publicBrand(o, input.brand);
  const subject = `You lost ${lotLabel} — payment was not received within 48 hours`;
  const rows = [
    { label: "Lot", value: lotLabel },
    { label: "Hammer price", value: input.amountText },
    ...(brand ? [{ label: "Brand", value: brand.name }] : []),
  ];
  const notice =
    "Payment was not received within 48 hours, so this piece has been removed from your cart and the award has been released. It is no longer yours. We never ask for card numbers by email.";
  const text = [
    "The award has been released",
    "",
    `Dear ${name},`,
    "",
    "You did not pay within 48 hours, so you have lost this piece.",
    "",
    ...rows.map((r) => `${r.label}: ${r.value}`),
    "",
    notice,
    "",
    `Your cart: ${o}/account`,
    footerText(o),
  ].join("\n");
  const html = layout({
    origin: o,
    title: "The award has been released",
    preheader: `You lost ${lotLabel} because payment was not received within 48 hours.`,
    heading: "The award has been released",
    greeting: `Dear ${name},`,
    paragraphs: [esc("You did not pay within 48 hours, so you have lost this piece.")],
    details: { title: "Released", rows },
    cta: { label: "View your cart", href: `${o}/account` },
    notice,
    footerNote: "Sent because the 48-hour payment window closed without payment.",
    kind: "forfeit",
    brand,
  });
  return { subject, text, html };
}

/**
 * Sandbox payment result. One letter per decided attempt (success or failure).
 * The price is the hammer on the sale, the same figure the desk charges.
 */
export function paymentLetter(input: {
  firstName: string;
  title: string;
  amountText: string;
  succeeded: boolean;
  origin: string;
}): Letter {
  const name = input.firstName.trim() || "there";
  const piece = input.title.trim() || "this piece";
  const line = input.succeeded
    ? `Payment for ${piece} at ${input.amountText} was successful.`
    : `Payment for ${piece} at ${input.amountText} was not successful.`;
  const subject = input.succeeded ? `Payment successful — ${piece}` : `Payment was not successful — ${piece}`;
  const rows = [
    { label: "Piece", value: piece },
    { label: "Price", value: input.amountText },
  ];
  const notice = input.succeeded
    ? "The test desk recorded this payment. No real money was taken. We never ask for card numbers by email."
    : "The test desk did not confirm this payment. No real money was taken. We never ask for card numbers by email.";
  const text = [
    input.succeeded ? "Payment successful" : "Payment was not successful",
    "",
    `Dear ${name},`,
    "",
    line,
    "",
    ...rows.map((row) => `${row.label}: ${row.value}`),
    "",
    notice,
    "",
    `Your account: ${input.origin}/account`,
    footerText(input.origin),
  ].join("\n");
  const html = layout({
    origin: input.origin,
    title: subject,
    preheader: line,
    heading: input.succeeded ? "Payment successful" : "Payment was not successful",
    greeting: `Dear ${name},`,
    paragraphs: [esc(line)],
    details: { title: "Payment", rows },
    cta: { label: "View your account", href: `${input.origin}/account` },
    notice,
    footerNote: "Sent because a test payment on your account was decided.",
    kind: "payment",
  });
  return { subject, text, html };
}

/** One-time password code. Same house letter as the others, with the digits large. Valid for 15 minutes. */
export function resetCodeLetter(input: { firstName: string; email: string; origin: string; code: string; minutes: number }): Letter {
  const name = input.firstName.trim() || "there";
  const subject = `Your Goharon code: ${input.code}`;
  const line = `Use this code to choose a new password. It works for ${input.minutes} minutes and only once.`;
  const text = [
    "Reset your password",
    "",
    `Hello ${name},`,
    "",
    line,
    "",
    input.code,
    "",
    "If you did not ask for this, you can ignore this email.",
    footerText(input.origin),
  ].join("\n");
  const html = layout({
    origin: input.origin,
    title: subject,
    preheader: `Your Goharon code is ${input.code}. It works for ${input.minutes} minutes.`,
    heading: "Reset your password",
    greeting: `Hello ${name},`,
    paragraphs: [esc(line), esc("If you did not ask for this, you can ignore this email.")],
    cta: { label: "Enter the code", href: `${input.origin}/forgot` },
    footerNote: "Sent because a new password was requested for this address.",
    kind: "verify",
    code: input.code,
    codeHref: `${input.origin}/forgot?code=${encodeURIComponent(input.code)}&email=${encodeURIComponent(input.email)}`,
  });
  return { subject, text, html };
}
export function verifyLetter(input: { firstName: string; origin: string; link: string; hours: number }): Letter {
  const name = input.firstName.trim() || "there";
  const subject = `Confirm your email for ${BRAND}`;
  const text = [
    "Confirm your email",
    "",
    `Hello ${name},`,
    "",
    "Use the link below once to confirm this address. Until you do, the account can browse but cannot place a bid.",
    input.link,
    "",
    `The link expires in ${input.hours} hours and cannot be used twice.`,
    footerText(input.origin),
  ].join("\n");
  const html = layout({
    origin: input.origin,
    title: "Confirm your email",
    preheader: "Confirm your email before you bid on Goharon.",
    heading: "Confirm your email",
    greeting: `Hello ${name},`,
    paragraphs: [
      esc("Use this link once to confirm the address. Until you do, you can browse the house but you cannot place a bid."),
      esc(`The link expires in ${input.hours} hours and cannot be used twice.`),
    ],
    cta: { label: "Confirm email", href: input.link },
    footerNote: "Sent because this address was used to register at Goharon.",
    kind: "verify",
  });
  return { subject, text, html };
}

/** Sent once, when the desk approves a registration. The reader already chose a password. */
export function approvalLetter(input: { firstName: string; origin: string }): Letter {
  const name = input.firstName.trim() || "there";
  const href = `${input.origin}/login`;
  const subject = "Your Goharon account has been approved";
  const line = "Your Goharon account has been approved. Open the link below and sign in with the email and password you chose.";
  const text = [
    subject,
    "",
    `Hello ${name},`,
    "",
    line,
    "",
    href,
    footerText(input.origin),
  ].join("\n");
  const html = layout({
    origin: input.origin,
    title: subject,
    preheader: "Your Goharon account has been approved.",
    heading: "Your account is approved",
    greeting: `Hello ${name},`,
    paragraphs: [esc(line)],
    cta: { label: "Sign in", href },
    footerNote: "Sent because the house approved this registration.",
    kind: "approved",
  });
  return { subject, text, html };
}

function publicBrand(origin: string, brand: string | null | undefined): { name: string; src: string } | undefined {
  const marks: Record<string, string> = {
    cartier: "Cartier",
    graff: "Graff",
    bvlgari: "Bvlgari",
    vancleef: "Van Cleef & Arpels",
    tiffany: "Tiffany & Co.",
    winston: "Harry Winston",
    chopard: "Chopard",
    mikimoto: "Mikimoto",
    buccellati: "Buccellati",
    pamp: "PAMP Suisse",
  };
  if (!brand || !marks[brand]) return undefined;
  return { name: marks[brand], src: `${assetBase(origin)}/brands/${brand}.png` };
}

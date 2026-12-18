/**
 * Pre-account identity scans. Images stay in identity_captures until signup
 * claims them. Face scores are what the browser model measured; this server
 * checks the thresholds again and keeps the JPEGs for the desk. It does not
 * call a liveness vendor.
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { getSql, type Sql } from "@/lib/db";
import { emailShape } from "@/lib/maison/email-check.server";
import { POSE_ORDER, anglesConsistent, trioAccepted, type FaceFrame, type Pose } from "@/lib/maison/face-check";
import { sendMail } from "@/lib/maison/mail/transport.server";
import { esc } from "@/lib/maison/mail/templates";
import { canonicalOrigin } from "@/lib/maison/origin.server";
import { allowRate } from "@/lib/maison/rate.server";

export type ScanKind = "id_card" | "passport";
type Slot = "document" | "right" | "front" | "left";

let ready: Promise<void> | null = null;

export function ensureIdentityStore(): Promise<void> {
  ready ??= createStore().catch((error) => {
    ready = null;
    throw error;
  });
  return ready;
}

async function createStore(): Promise<void> {
  const sql = await getSql();
  await sql.query(
    `create table if not exists identity_captures (
      id text primary key,
      kind text not null,
      document_kind text,
      status text not null,
      email text,
      token_hash text,
      human_score numeric,
      age_estimate numeric,
      image_document text,
      image_right text,
      image_front text,
      image_left text,
      detail text,
      user_id text,
      created_at timestamptz not null default now(),
      expires_at timestamptz
    )`,
  );
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Canonical base64 of a real JPEG, or null. */
export function decodeJpeg(input: unknown, maxBytes: number): string | null {
  if (typeof input !== "string") return null;
  const raw = input.replace(/^data:image\/jpeg;base64,/i, "").replace(/\s/g, "");
  if (raw.length < 80 || raw.length > Math.ceil(maxBytes * 1.4)) return null;
  const buf = Buffer.from(raw, "base64");
  if (buf.length < 80 || buf.length > maxBytes) return null;
  if (buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) return null;
  if (buf[buf.length - 2] !== 0xff || buf[buf.length - 1] !== 0xd9) return null;
  return buf.toString("base64");
}

function num(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : Number.NaN;
}

function asPose(value: unknown): Pose | null {
  return value === "right" || value === "front" || value === "left" ? value : null;
}

function readFaceSubmission(
  body: unknown,
):
  | { ok: true; images: Record<Pose, string>; human: number; age: number }
  | { ok: false; error: string; status: number } {
  const framesIn =
    body && typeof body === "object" && Array.isArray((body as { frames?: unknown }).frames)
      ? (body as { frames: unknown[] }).frames
      : null;
  if (!framesIn || framesIn.length !== 3) return { ok: false, error: "Three face scans are required.", status: 400 };
  const frames: FaceFrame[] = [];
  const images: Record<Pose, string> = { right: "", front: "", left: "" };
  for (let i = 0; i < 3; i += 1) {
    const row = framesIn[i];
    if (!row || typeof row !== "object") return { ok: false, error: "Three face scans are required.", status: 400 };
    const pose = asPose((row as { pose?: unknown }).pose);
    if (pose !== POSE_ORDER[i]) {
      return { ok: false, error: "Three scans are required: right side, front, then left side.", status: 400 };
    }
    const jpeg = decodeJpeg((row as { jpeg?: unknown }).jpeg, 180_000);
    if (!jpeg) return { ok: false, error: "Each scan must be a JPEG photograph.", status: 400 };
    images[pose] = jpeg;
    frames.push({
      pose,
      yaw: num((row as { yaw?: unknown }).yaw),
      real: num((row as { real?: unknown }).real),
      age: num((row as { age?: unknown }).age),
      faces: num((row as { faces?: unknown }).faces),
      motion: num((row as { motion?: unknown }).motion),
    });
  }
  const hashes = new Set(Object.values(images).map((jpeg) => createHash("sha256").update(jpeg).digest("hex")));
  if (hashes.size < 3) {
    return { ok: false, error: "The three scans are the same picture. Turn your head for each one.", status: 400 };
  }
  const verdict = trioAccepted(frames);
  if (!verdict.ok) return { ok: false, error: verdict.error, status: 400 };
  return { ok: true, images, human: verdict.human, age: verdict.age };
}

export async function storeAngleCapture(
  body: unknown,
): Promise<{ ok: true; id: string; status: "review" } | { ok: false; error: string; status: number }> {
  if (!(await allowRate("identity:face", 40, 10 * 60 * 1000))) {
    return { ok: false, error: "Too many face checks. Wait a few minutes.", status: 429 };
  }
  const parsed = readAngleSubmission(body);
  if (!parsed.ok) return parsed;
  await ensureIdentityStore();
  const sql = await getSql();
  const id = randomUUID();
  await sql.query(
    `insert into identity_captures
      (id, kind, status, image_right, image_front, image_left, detail, expires_at)
     values ($1, 'face', 'review', $2, $3, $4, $5, now() + interval '6 hours')`,
    [
      id,
      parsed.images.right,
      parsed.images.front,
      parsed.images.left,
      `three-quarter angles yaw right ${parsed.yaws.right} front ${parsed.yaws.front} left ${parsed.yaws.left}; no age estimate; live-presence saved for review`,
    ],
  );
  return { ok: true, id, status: "review" };
}

function readAngleSubmission(
  body: unknown,
):
  | { ok: true; images: Record<Pose, string>; yaws: Record<Pose, number> }
  | { ok: false; error: string; status: number } {
  const framesIn =
    body && typeof body === "object" && Array.isArray((body as { frames?: unknown }).frames)
      ? (body as { frames: unknown[] }).frames
      : null;
  if (!framesIn || framesIn.length !== 3) return { ok: false, error: "Three face angles are required.", status: 400 };
  const images: Record<Pose, string> = { right: "", front: "", left: "" };
  const yaws: Record<Pose, number> = { right: Number.NaN, front: Number.NaN, left: Number.NaN };
  for (let i = 0; i < 3; i += 1) {
    const row = framesIn[i];
    if (!row || typeof row !== "object") return { ok: false, error: "Three face angles are required.", status: 400 };
    const pose = asPose((row as { pose?: unknown }).pose);
    if (pose !== POSE_ORDER[i]) {
      return { ok: false, error: "Three angles are required: right three-quarter, front, then left three-quarter.", status: 400 };
    }
    const faces = num((row as { faces?: unknown }).faces);
    if (faces !== 1) return { ok: false, error: "Each scan must contain exactly one visible face.", status: 422 };
    const jpeg = decodeJpeg((row as { jpeg?: unknown }).jpeg, 900_000);
    if (!jpeg) return { ok: false, error: "Each scan must be a JPEG photograph.", status: 400 };
    images[pose] = jpeg;
    yaws[pose] = num((row as { yaw?: unknown }).yaw);
  }
  const hashes = new Set(Object.values(images).map((jpeg) => createHash("sha256").update(jpeg).digest("hex")));
  if (hashes.size < 3) {
    return { ok: false, error: "The three scans are the same picture. Turn your head for each one.", status: 400 };
  }
  const poseError = anglesConsistent(yaws);
  if (poseError) return { ok: false, error: poseError, status: 422 };
  return { ok: true, images, yaws };
}

export async function storeFace(
  body: unknown,
): Promise<{ ok: true; id: string; human: number; age: number } | { ok: false; error: string; status: number }> {
  if (!(await allowRate("identity:face", 40, 10 * 60 * 1000))) {
    return { ok: false, error: "Too many face checks. Wait a few minutes.", status: 429 };
  }
  const parsed = readFaceSubmission(body);
  if (!parsed.ok) return parsed;
  await ensureIdentityStore();
  const sql = await getSql();
  const id = randomUUID();
  await sql.query(
    `insert into identity_captures
      (id, kind, status, human_score, age_estimate, image_right, image_front, image_left, detail, expires_at)
     values ($1, 'face', 'passed', $2, $3, $4, $5, $6, $7, now() + interval '6 hours')`,
    [
      id,
      parsed.human,
      parsed.age,
      parsed.images.right,
      parsed.images.front,
      parsed.images.left,
      `on-device antispoof ${parsed.human} age ${parsed.age}`,
    ],
  );
  return { ok: true, id, human: parsed.human, age: parsed.age };
}

export async function storeDocument(
  kind: ScanKind,
  jpegInput: unknown,
  email: string | null,
): Promise<{ ok: true; id: string } | { ok: false; error: string; status: number }> {
  const jpeg = decodeJpeg(jpegInput, 480_000);
  if (!jpeg) return { ok: false, error: "The photograph must be a JPEG of the document.", status: 400 };
  if (email && !emailShape(email)) return { ok: false, error: "Enter a valid email address.", status: 400 };
  await ensureIdentityStore();
  const sql = await getSql();
  const id = randomUUID();
  await sql.query(
    `insert into identity_captures (id, kind, document_kind, status, email, image_document, detail, expires_at)
     values ($1, 'document', $2, 'ready', $3, $4, $5, now() + interval '6 hours')`,
    [id, kind, email, jpeg, kind === "id_card" ? "identity card" : "passport"],
  );
  return { ok: true, id };
}

export async function createDocLink(
  email: string,
  kind: ScanKind,
  originHint?: string | null,
): Promise<{ ok: true; token: string } | { ok: false; error: string; status: number }> {
  const to = email.trim().toLowerCase();
  if (!emailShape(to)) return { ok: false, error: "Enter a valid email address.", status: 400 };
  if (!(await allowRate(`doclink3:${to}`, 3, 60 * 60 * 1000))) {
    return { ok: false, error: "Too many camera links. Each email can ask for 3 an hour.", status: 429 };
  }
  await ensureIdentityStore();
  const token = randomBytes(32).toString("base64url");
  const sql = await getSql();
  const id = randomUUID();
  await sql.query(
    `insert into identity_captures (id, kind, document_kind, status, email, token_hash, detail, expires_at)
     values ($1, 'document', $2, 'pending_link', $3, $4, 'phone link', now() + interval '30 minutes')`,
    [id, kind, to, hashToken(token)],
  );
  let origin = "";
  try {
    origin = linkOrigin(originHint);
  } catch {
    return { ok: false, error: "The house could not build the phone link.", status: 500 };
  }
  const href = `${origin}/capture-doc?token=${encodeURIComponent(token)}`;
  const label = kind === "id_card" ? "identity card" : "passport photo page";
  const sent = await sendMail({
    id,
    kind: "verify",
    to,
    subject: "Photograph your identity document",
    text: `Open this link on your phone and photograph your ${label}. The link works for 30 minutes.\n${href}\nIf you did not ask for this, ignore the email.\n`,
    html: `<p style="font-family:Georgia,serif;font-size:16px;color:#171714">Open this link on your phone and photograph your ${esc(label)}.</p><p><a href="${esc(href)}">Open the camera</a></p><p style="color:#6f6a60;font-size:13px">The link works for 30 minutes. If you did not ask for this, ignore the email.</p>`,
  });
  if (!sent.ok) {
    await sql.query(`delete from identity_captures where id = $1 and status = 'pending_link'`, [id]);
    return { ok: false, error: "The camera link could not be emailed. Try again in a moment.", status: 422 };
  }
  return { ok: true, token };
}

export async function pollDocLink(
  token: string,
): Promise<{ ok: true; ready: boolean; id?: string; kind: ScanKind } | { ok: false; error: string; status: number }> {
  if (!token || token.length < 20 || token.length > 200) return { ok: false, error: "This link is not valid.", status: 400 };
  await ensureIdentityStore();
  const sql = await getSql();
  const rows = await sql.query<{ id: string; status: string; document_kind: string | null }>(
    `select id, status, document_kind from identity_captures
      where token_hash = $1 and kind = 'document' and expires_at > now()`,
    [hashToken(token)],
  );
  const row = rows[0];
  if (!row) return { ok: false, error: "This link has expired. Ask for a new one.", status: 404 };
  const kind: ScanKind = row.document_kind === "passport" ? "passport" : "id_card";
  if (row.status === "ready") return { ok: true, ready: true, id: row.id, kind };
  return { ok: true, ready: false, kind };
}

function linkOrigin(hint?: string | null): string {
  const raw = (hint ?? "").trim();
  if (raw) {
    try {
      const url = new URL(raw);
      const host = url.hostname.toLowerCase();
      const trusted =
        host === "localhost" ||
        host === "127.0.0.1" ||
        host === "grok.me" ||
        host.endsWith(".grok.me") ||
        host === "grok-sandbox.com" ||
        host.endsWith(".grok-sandbox.com");
      const loopback = host === "localhost" || host === "127.0.0.1";
      if (trusted && (url.protocol === "https:" || (url.protocol === "http:" && loopback))) return url.origin;
    } catch {
      /* fall through */
    }
  }
  return canonicalOrigin();
}

export async function completeDocLink(
  token: string,
  jpegInput: unknown,
): Promise<{ ok: true; id: string } | { ok: false; error: string; status: number }> {
  const jpeg = decodeJpeg(jpegInput, 480_000);
  if (!jpeg) return { ok: false, error: "The photograph must be a JPEG of the document.", status: 400 };
  if (!token || token.length < 20 || token.length > 200) return { ok: false, error: "This link is not valid.", status: 400 };
  await ensureIdentityStore();
  const sql = await getSql();
  const rows = await sql.query<{ id: string }>(
    `update identity_captures
        set status = 'ready', image_document = $2, expires_at = now() + interval '6 hours'
      where token_hash = $1 and kind = 'document' and status = 'pending_link' and expires_at > now()
      returning id`,
    [hashToken(token), jpeg],
  );
  if (!rows[0]) return { ok: false, error: "This link has expired or was already used.", status: 404 };
  return { ok: true, id: rows[0].id };
}

export async function createFaceLink(
  email: string,
  originHint?: string | null,
): Promise<{ ok: true; token: string } | { ok: false; error: string; status: number }> {
  const to = email.trim().toLowerCase();
  if (!emailShape(to)) return { ok: false, error: "Enter a valid email address.", status: 400 };
  if (!(await allowRate(`facelink3:${to}`, 3, 60 * 60 * 1000))) {
    return { ok: false, error: "Too many camera links. Each email can ask for 3 an hour.", status: 429 };
  }
  await ensureIdentityStore();
  const token = randomBytes(32).toString("base64url");
  const sql = await getSql();
  const id = randomUUID();
  await sql.query(
    `insert into identity_captures (id, kind, status, email, token_hash, detail, expires_at)
     values ($1, 'face', 'pending_link', $2, $3, 'phone link', now() + interval '30 minutes')`,
    [id, to, hashToken(token)],
  );
  let origin = "";
  try {
    origin = linkOrigin(originHint);
  } catch {
    return { ok: false, error: "The house could not build the phone link.", status: 500 };
  }
  const href = `${origin}/capture-face?token=${encodeURIComponent(token)}`;
  const sent = await sendMail({
    id,
    kind: "verify",
    to,
    subject: "Scan your face",
    text: `Open this link on your phone and scan your face: right side, then front, then left side. The link works for 30 minutes.\n${href}\nIf you did not ask for this, ignore the email.\n`,
    html: `<p style="font-family:Georgia,serif;font-size:16px;color:#171714">Open this link on your phone and scan your face. Right side, then front, then left side.</p><p><a href="${esc(href)}">Open the camera</a></p><p style="color:#6f6a60;font-size:13px">The link works for 30 minutes. If you did not ask for this, ignore the email.</p>`,
  });
  if (!sent.ok) {
    await sql.query(`delete from identity_captures where id = $1 and status = 'pending_link'`, [id]);
    return { ok: false, error: "The camera link could not be emailed. Try again in a moment.", status: 422 };
  }
  return { ok: true, token };
}

export async function pollFaceLink(
  token: string,
): Promise<{ ok: true; ready: boolean; id?: string; status?: string; human?: number; age?: number } | { ok: false; error: string; status: number }> {
  if (!token || token.length < 20 || token.length > 200) return { ok: false, error: "This link is not valid.", status: 400 };
  await ensureIdentityStore();
  const sql = await getSql();
  const rows = await sql.query<{ id: string; status: string; human_score: string | null; age_estimate: string | null }>(
    `select id, status, human_score, age_estimate from identity_captures
      where token_hash = $1 and kind = 'face' and expires_at > now()`,
    [hashToken(token)],
  );
  const row = rows[0];
  if (!row) return { ok: false, error: "This link has expired. Ask for a new one.", status: 404 };
  if (row.status === "passed" || row.status === "review") {
    const human = Number(row.human_score);
    const age = Number(row.age_estimate);
    return {
      ok: true,
      ready: true,
      id: row.id,
      status: row.status,
      human: row.human_score == null || !Number.isFinite(human) ? undefined : human,
      age: row.age_estimate == null || !Number.isFinite(age) ? undefined : age,
    };
  }
  return { ok: true, ready: false };
}

export async function completeFaceLink(
  token: string,
  body: unknown,
): Promise<{ ok: true; id: string; status: "review" } | { ok: false; error: string; status: number }> {
  if (!token || token.length < 20 || token.length > 200) return { ok: false, error: "This link is not valid.", status: 400 };
  const parsed = readAngleSubmission(body);
  if (!parsed.ok) return parsed;
  await ensureIdentityStore();
  const sql = await getSql();
  const rows = await sql.query<{ id: string }>(
    `update identity_captures
        set status = 'review', human_score = null, age_estimate = null,
            image_right = $2, image_front = $3, image_left = $4,
            detail = $5, expires_at = now() + interval '6 hours'
      where token_hash = $1 and kind = 'face' and status = 'pending_link' and expires_at > now()
      returning id`,
    [
      hashToken(token),
      parsed.images.right,
      parsed.images.front,
      parsed.images.left,
      `phone three-quarter angles yaw right ${parsed.yaws.right} front ${parsed.yaws.front} left ${parsed.yaws.left}; saved for review`,
    ],
  );
  if (!rows[0]) return { ok: false, error: "This link has expired or was already used.", status: 404 };
  return { ok: true, id: rows[0].id, status: "review" };
}

export class IdentityClaimError extends Error {}

export async function claimIdentity(
  sql: Sql,
  userId: string,
  input: {
    faceCaptureId?: string;
    documentCaptureId?: string;
    requireIdentity?: boolean;
    documentKind: ScanKind | null;
  },
): Promise<
  | {
      faceHuman: number | null;
      faceAge: number | null;
      faceStatus: string | null;
      faceId: string | null;
      docId: string | null;
    }
> {
  const faceId = input.faceCaptureId?.trim() || "";
  const docId = input.documentCaptureId?.trim() || "";
  if (!input.requireIdentity && !faceId && !docId) {
    return { faceHuman: null, faceAge: null, faceStatus: null, faceId: null, docId: null };
  }
  if (input.requireIdentity && (!faceId || !docId)) {
    throw new IdentityClaimError("Photograph the document and finish the face check before you create the account.");
  }
  const account = await sql.query<{ email: string }>(`select email from "user" where id = $1`, [userId]);
  const email = String(account[0]?.email ?? "").trim().toLowerCase();
  if (!email) throw new IdentityClaimError("The account could not be read.");

  let faceHuman: number | null = null;
  let faceAge: number | null = null;
  let faceStatus: string | null = null;
  let boundFace: string | null = null;
  if (faceId) {
    const rows = await sql.query<{ id: string; human_score: unknown; age_estimate: unknown; status: string }>(
      `update identity_captures
          set user_id = $2
        where id = $1 and kind = 'face' and status in ('passed', 'review') and user_id is null
          and created_at > now() - interval '6 hours'
        returning id, human_score, age_estimate, status`,
      [faceId, userId],
    );
    const row = rows[0];
    if (!row) throw new IdentityClaimError("The face check was not found or was already used. Run it again.");
    const human = Number(row.human_score);
    const age = Number(row.age_estimate);
    faceHuman = row.human_score == null || !Number.isFinite(human) ? null : human;
    faceAge = row.age_estimate == null || !Number.isFinite(age) ? null : age;
    faceStatus = row.status === "review" ? "review" : "passed";
    boundFace = row.id;
  }

  let boundDoc: string | null = null;
  if (docId) {
    const found = await sql.query<{ id: string; email: string | null; document_kind: string | null }>(
      `select id, email, document_kind from identity_captures
        where id = $1 and kind = 'document' and status = 'ready' and user_id is null
          and created_at > now() - interval '6 hours'`,
      [docId],
    );
    const row = found[0];
    if (!row) throw new IdentityClaimError("The document photograph was not found. Take it again.");
    const stamped = String(row.email ?? "").trim().toLowerCase();
    if (stamped && stamped !== email) throw new IdentityClaimError("That document photograph belongs to a different email.");
    if (input.documentKind && row.document_kind && row.document_kind !== input.documentKind) {
      throw new IdentityClaimError("The photograph does not match the document for the country you chose.");
    }
    const claimed = await sql.query<{ id: string }>(
      `update identity_captures set user_id = $2, email = $3 where id = $1 and user_id is null returning id`,
      [docId, userId, email],
    );
    if (!claimed[0]) throw new IdentityClaimError("The document photograph was already used. Take it again.");
    boundDoc = claimed[0].id;
  }
  return { faceHuman, faceAge, faceStatus, faceId: boundFace, docId: boundDoc };
}

export async function readCaptureImage(id: string, slot: Slot): Promise<Buffer | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const column =
    slot === "document" ? "image_document" : slot === "right" ? "image_right" : slot === "front" ? "image_front" : "image_left";
  await ensureIdentityStore();
  const sql = await getSql();
  const rows = await sql.query<Record<string, string | null>>(
    `select ${column} as image from identity_captures where id = $1 and user_id is not null`,
    [id],
  );
  const raw = rows[0]?.image;
  if (!raw) return null;
  const buf = Buffer.from(raw, "base64");
  if (buf.length < 80 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  return buf;
}

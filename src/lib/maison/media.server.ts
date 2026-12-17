/**
 * Validated media store (QA H4, M8 / SEC-09, SEC-17, DB-06).
 *
 * Files are checked by MAGIC BYTES (the declared Content-Type is not trusted),
 * size-capped, de-duplicated by SHA-256, stored in media_assets and served
 * from same-origin /media/<id> with nosniff + a sandboxing CSP. Lots store only
 * that path. Production note: Postgres bytea is fine for a catalogue of this
 * size; move bodies to object storage (R2/S3/Blob) when it grows — only this
 * module changes.
 */
import { createHash } from "node:crypto";
import { getSql } from "@/lib/db";
import { MEDIA_LIMITS, MIN_IMAGE_EDGE, type MediaKind } from "./media-limits";

export type Sniffed = { mime: string; kind: MediaKind; width: number | null; height: number | null };

export function sniff(buf: Uint8Array): Sniffed | null {
  const b = buf;
  const at = (i: number) => b[i] ?? -1;
  const ascii = (i: number, s: string) => s.split("").every((c, k) => at(i + k) === c.charCodeAt(0));
  if (at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) {
    const dim = jpegSize(b);
    return { mime: "image/jpeg", kind: "image", width: dim?.[0] ?? null, height: dim?.[1] ?? null };
  }
  if ([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => at(i) === v)) {
    const w = (at(16) << 24) | (at(17) << 16) | (at(18) << 8) | at(19);
    const h = (at(20) << 24) | (at(21) << 16) | (at(22) << 8) | at(23);
    return { mime: "image/png", kind: "image", width: w >>> 0, height: h >>> 0 };
  }
  if (ascii(0, "RIFF") && ascii(8, "WEBP")) {
    let w: number | null = null;
    let h: number | null = null;
    if (ascii(12, "VP8X")) {
      w = 1 + (at(24) | (at(25) << 8) | (at(26) << 16));
      h = 1 + (at(27) | (at(28) << 8) | (at(29) << 16));
    } else if (ascii(12, "VP8 ")) {
      w = (at(26) | (at(27) << 8)) & 0x3fff;
      h = (at(28) | (at(29) << 8)) & 0x3fff;
    } else if (ascii(12, "VP8L")) {
      const bits = at(21) | (at(22) << 8) | (at(23) << 16) | (at(24) << 24);
      w = (bits & 0x3fff) + 1;
      h = ((bits >> 14) & 0x3fff) + 1;
    }
    return { mime: "image/webp", kind: "image", width: w, height: h };
  }
  if (ascii(4, "ftyp")) return { mime: "video/mp4", kind: "video", width: null, height: null };
  if (at(0) === 0x1a && at(1) === 0x45 && at(2) === 0xdf && at(3) === 0xa3) return { mime: "video/webm", kind: "video", width: null, height: null };
  if (ascii(0, "glTF") && at(4) === 2) return { mime: "model/gltf-binary", kind: "model", width: null, height: null };
  return null;
}

function jpegSize(b: Uint8Array): [number, number] | null {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    const len = (b[i + 2] << 8) | b[i + 3];
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return [(b[i + 7] << 8) | b[i + 8], (b[i + 5] << 8) | b[i + 6]];
    }
    i += 2 + len;
  }
  return null;
}

export type UploadMeta = {
  expectKind: MediaKind;
  license: string | null;
  credit: string | null;
  sourceUrl: string | null;
  exactScan: boolean;
  provenance: "owner_upload" | "illustrative";
};

export type UploadResult = { ok: true; id: string; url: string; mime: string; width: number | null; height: number | null; deduplicated: boolean } | { ok: false; status: number; error: string };

export function validateUpload(buf: Uint8Array, meta: UploadMeta): { ok: true; sniffed: Sniffed } | { ok: false; status: number; error: string } {
  if (buf.byteLength === 0) return { ok: false, status: 400, error: "The file is empty." };
  if (buf.byteLength > MEDIA_LIMITS[meta.expectKind]) {
    return { ok: false, status: 413, error: `The file is larger than ${(MEDIA_LIMITS[meta.expectKind] / 1_000_000).toFixed(0)} MB.` };
  }
  const sniffed = sniff(buf);
  if (!sniffed) return { ok: false, status: 415, error: "Unsupported file. Use JPEG, PNG or WebP photos, MP4/WebM video, or a .glb model." };
  if (sniffed.kind !== meta.expectKind) return { ok: false, status: 415, error: `That file is a ${sniffed.kind}, not a ${meta.expectKind}.` };
  if (sniffed.kind === "image" && sniffed.width != null && sniffed.height != null && Math.min(sniffed.width, sniffed.height) < MIN_IMAGE_EDGE) {
    return { ok: false, status: 422, error: `Photographs must be at least ${MIN_IMAGE_EDGE}px on the short side for a sale page.` };
  }
  if (meta.sourceUrl && !/^https:\/\/[^\s"<>]{3,490}$/.test(meta.sourceUrl)) return { ok: false, status: 400, error: "Source must be an https:// link." };
  if (meta.exactScan && sniffed.kind !== "model") return { ok: false, status: 400, error: "Only a 3D model can be marked as an exact scan." };
  return { ok: true, sniffed };
}

export async function storeUpload(buf: Uint8Array, meta: UploadMeta, userId: string): Promise<UploadResult> {
  const checked = validateUpload(buf, meta);
  if (!checked.ok) return checked;
  const sha = createHash("sha256").update(buf).digest("hex");
  const sql = await getSql();
  const existing = await sql.query<{ id: string }>(`select id from media_assets where sha256 = $1 and kind = $2 limit 1`, [sha, checked.sniffed.kind]);
  if (existing[0]) {
    return { ok: true, id: existing[0].id, url: `/media/${existing[0].id}`, mime: checked.sniffed.mime, width: checked.sniffed.width, height: checked.sniffed.height, deduplicated: true };
  }
  const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "video/mp4": "mp4", "video/webm": "webm", "model/gltf-binary": "glb" }[checked.sniffed.mime] ?? "bin";
  const id = `${crypto.randomUUID()}.${ext}`;
  await sql.query(
    `insert into media_assets (id, kind, mime, bytes, sha256, width, height, data, license, credit, source_url, provenance, is_exact_scan, uploaded_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
    [id, checked.sniffed.kind, checked.sniffed.mime, buf.byteLength, sha, checked.sniffed.width, checked.sniffed.height, Buffer.from(buf),
     meta.license, meta.credit, meta.sourceUrl, meta.provenance, meta.exactScan, userId],
  );
  await sql.query(`insert into audit_log (id, actor_id, action, target, detail) values ($1,$2,'media.upload',$3,$4)`, [
    crypto.randomUUID(), userId, id, `${checked.sniffed.mime} ${buf.byteLength} bytes${meta.credit ? ` · credit: ${meta.credit}` : ""}`,
  ]);
  return { ok: true, id, url: `/media/${id}`, mime: checked.sniffed.mime, width: checked.sniffed.width, height: checked.sniffed.height, deduplicated: false };
}

export const MEDIA_HEADERS = {
  "x-content-type-options": "nosniff",
  "content-security-policy": "default-src 'none'; sandbox",
  "cross-origin-resource-policy": "same-origin",
};

function headersFor(mime: string): Record<string, string> {
  if (!mime.startsWith("model/")) return MEDIA_HEADERS;
  // `sandbox` on a GLB makes the browser treat the file as an opaque document,
  // so the 3D viewer cannot read it. Models are not HTML; nosniff is enough.
  return {
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'",
    "cross-origin-resource-policy": "same-origin",
  };
}

export async function serveMedia(id: string): Promise<Response> {
  if (!/^[A-Za-z0-9-]{36}\.(jpg|png|webp|mp4|webm|glb)$/.test(id)) return new Response("Not found", { status: 404 });
  const sql = await getSql();
  const rows = await sql.query<{ mime: string; data: Uint8Array; sha256: string }>(`select mime, data, sha256 from media_assets where id = $1`, [id]);
  const row = rows[0];
  if (!row) return new Response("Not found", { status: 404 });
  return new Response(toBody(row.data), {
    headers: { ...headersFor(row.mime), "content-type": row.mime, "cache-control": "public, max-age=31536000, immutable", etag: `"${row.sha256}"` },
  });
}

function toBody(data: Uint8Array | string): ArrayBuffer {
  const u8 = typeof data === "string" ? Buffer.from(data.replace(/^\\x/, ""), "hex") : data;
  return u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) as ArrayBuffer;
}

/** Serve a legacy base64 data: URL still stored on an old lot row, after re-validating it. */
export async function serveLegacy(lotId: string, field: string, index: number): Promise<Response> {
  if (!["image", "gallery", "video", "model"].includes(field) || !Number.isInteger(index) || index < 0 || index > 20) {
    return new Response("Not found", { status: 404 });
  }
  const sql = await getSql();
  const rows = await sql.query<Record<string, unknown>>(
    `select image, gallery, video, model from lots where id = $1 and archived_at is null`,
    [lotId],
  );
  const row = rows[0];
  if (!row) return new Response("Not found", { status: 404 });
  let value: unknown = row[field];
  if (field === "gallery") {
    try {
      value = (JSON.parse(String(row.gallery ?? "[]")) as unknown[])[index];
    } catch {
      value = null;
    }
  }
  const isPhotoField = field === "image" || field === "gallery";
  const m = typeof value === "string" ? /^data:([a-z0-9.+/-]+);base64,(.*)$/is.exec(value) : null;
  if (!m) return new Response("Not found", { status: 404 });
  const bytes = new Uint8Array(Buffer.from(m[2], "base64"));
  const sniffed = sniff(bytes);
  if (!sniffed || (isPhotoField && !sniffed.mime.startsWith("image/"))) {
    // Never serve unverifiable bytes. For photos show the honest "photograph to
    // come" placeholder instead of a broken image; video/model viewers fall back.
    return isPhotoField
      ? new Response(null, { status: 302, headers: { location: "/reference/missing-photo.svg", "cache-control": "no-store" } })
      : new Response("Unsupported media", { status: 415, headers: MEDIA_HEADERS });
  }
  return new Response(toBody(bytes), {
    headers: { ...MEDIA_HEADERS, "content-type": sniffed.mime, "cache-control": "public, max-age=300" },
  });
}

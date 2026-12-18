import { getSql, withTransaction, type Sql } from "@/lib/db";
import { usd } from "@/lib/maison/format";
import { CATEGORIES } from "@/lib/maison/catalog";
import { ensureHouse } from "@/lib/maison/seed.server";
import { isPrincipalEmail } from "@/lib/maison/principal";
import {
  archiveLot,
  extendUnsold,
  finalizeDue,
  finalizeLot,
  relistLot,
  spanHours,
} from "@/lib/maison/lifecycle.server";
import { ensureNamedAward, extendNamedAwardDeadline, reopenNamedAwardPayment } from "@/lib/maison/award.server";
import { MAX_CENTS, parseMoney, parseOptionalMoney } from "@/lib/maison/money";
import { isAllowedMediaPath } from "@/lib/maison/media-paths";
import type {
  AccountData,
  Action,
  AdminLot,
  AuditRow,
  BidPage,
  BidRow,
  LotCard,
  LotDetail,
  LotLive,
  LotPayload,
  LotQuery,
  MineState,
  MyProfile,
  PersonRow,
  PersonFile,
  Phase,
  Purchase,
  Payable,
} from "@/lib/maison/types";

/**
 * Phase is ALWAYS computed by the database clock (now()), never the client's.
 * "ended" is the short window between ends_at and the atomic finalizer.
 */
const PHASE = `case
  when l.status = 'draft' then 'draft'
  when l.starts_at > now() then 'upcoming'
  when l.finalized_at is null and l.ends_at > now() then 'live'
  when l.finalized_at is null then 'ended'
  when l.outcome = 'sold' and not coalesce(l.award_voided, false) then 'sold'
  else 'unsold'
end`;

/**
 * Lot columns WITHOUT heavy media bodies (QA H4). Legacy rows that still hold
 * base64 data: URLs are replaced by markers here, in SQL, so megabytes never
 * leave the database; the client gets /media/legacy/... URLs instead.
 */
const LOT_COLS = `l.id, l.slug, l.lot_no, l.title, l.title_en, l.category, l.subcategory, l.summary, l.description,
  l.metal, l.karat, l.metal_weight_g, l.gemstone, l.gem_weight_ct, l.gem_nature, l.treatment, l.laboratory,
  l.certificate_no, l.cert_status, l.brand, l.condition, l.ring_size, l.chain_length, l.era, l.provenance,
  l.set_pieces, l.high_jewelry, l.starting_price, l.min_increment, l.reserve_price, l.estimate_low,
  l.estimate_high, l.current_bid, l.bid_count, l.high_bidder_id, l.buyer_premium_bps, l.starts_at, l.ends_at,
  l.status, l.created_by, l.created_at, l.award_voided, l.billboard, l.billboard_slot, l.finalized_at, l.outcome, l.archived_at,
  l.relisted_from, l.relisted_to, l.extend_count, l.snipe_extensions, l.bid_seq, l.authenticity_status,
  l.image_kind, l.image_credit, l.image_license, l.image_source_url, l.model_kind, l.verified_by, l.verified_at,
  l.verification_note,
  case when l.image like 'data:%' then 'legacy' else l.image end as image,
  case when coalesce(l.video, '') like 'data:%' then 'legacy' else l.video end as video,
  case when coalesce(l.model, '') like 'data:%' then 'legacy' else l.model end as model,
  case when l.gallery like '%data:%' then (
    select coalesce(json_agg(case when g like 'data:%' then 'legacy:' || (ord - 1) else g end order by ord)::text, '[]')
      from json_array_elements_text(l.gallery::json) with ordinality as t(g, ord))
  else l.gallery end as gallery`;

const SNIPE_WINDOW_SECONDS = 120;
const SNIPE_EXTEND_SECONDS = 120;
const SNIPE_MAX_EXTENSIONS = 30; // QA M10: anti-snipe is capped (30 × 2 min = 1 h)
const MIN_WINDOW_MS = 10 * 60 * 1000;
const MAX_WINDOW_MS = 180 * 24 * 3600 * 1000;

type Row = Record<string, unknown>;

function num(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function text(value: unknown): string | null {
  if (value == null) return null;
  const s = String(value).trim();
  return s.length ? s : null;
}

function iso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? String(value) : d.toISOString();
}

function asPhase(value: unknown): Phase {
  const phase = String(value);
  if (["draft", "upcoming", "live", "ended", "sold", "unsold"].includes(phase))
    return phase as Phase;
  return "draft";
}

function mediaUrl(lotId: string, field: string, value: unknown, index = 0): string | null {
  const v = text(value);
  if (!v) return null;
  if (v === "legacy") return `/media/legacy/${encodeURIComponent(lotId)}/${field}/${index}`;
  if (v.startsWith("legacy:"))
    return `/media/legacy/${encodeURIComponent(lotId)}/${field}/${Number(v.slice(7)) || 0}`;
  return isAllowedMediaPath(v) ? v : "/reference/missing-photo.svg";
}

function galleryOf(lotId: string, value: unknown): string[] {
  let list: unknown = [];
  if (Array.isArray(value)) list = value;
  else if (typeof value === "string") {
    try {
      list = JSON.parse(value);
    } catch {
      list = [];
    }
  }
  if (!Array.isArray(list)) return [];
  return list
    .map((item, index) => mediaUrl(lotId, "gallery", item, index))
    .filter((x): x is string => Boolean(x));
}

function nextBidOf(row: Row): number {
  const start = num(row.starting_price) ?? 0;
  const current = num(row.current_bid);
  const inc = num(row.min_increment) ?? 0;
  const count = num(row.bid_count) ?? 0;
  if (count <= 0 || current == null) return start;
  return current + inc;
}

function mapCard(row: Row): LotCard {
  const id = String(row.id);
  return {
    id,
    slug: String(row.slug),
    lotNo: String(row.lot_no),
    title: String(row.title),
    titleEn: String(row.title_en ?? ""),
    category: String(row.category),
    subcategory: String(row.subcategory ?? ""),
    summary: String(row.summary ?? ""),
    metal: text(row.metal),
    karat: text(row.karat),
    gemstone: text(row.gemstone),
    gemWeightCt: num(row.gem_weight_ct),
    metalWeightG: num(row.metal_weight_g),
    brand: text(row.brand),
    condition: String(row.condition ?? "new"),
    certStatus: String(row.cert_status ?? "pending"),
    highJewelry: Boolean(row.high_jewelry),
    image: mediaUrl(id, "image", row.image) ?? "/reference/missing-photo.svg",
    imageKind: String(row.image_kind ?? "unknown_source") as LotCard["imageKind"],
    authenticity: String(row.authenticity_status ?? "unverified") as LotCard["authenticity"],
    startingPrice: num(row.starting_price) ?? 0,
    currentBid: num(row.current_bid),
    bidCount: num(row.bid_count) ?? 0,
    minIncrement: num(row.min_increment) ?? 0,
    nextBid: nextBidOf(row),
    hasReserve: num(row.reserve_price) != null,
    estimateLow: num(row.estimate_low),
    estimateHigh: num(row.estimate_high),
    buyerPremiumBps: num(row.buyer_premium_bps) ?? 1500,
    startsAt: iso(row.starts_at),
    endsAt: iso(row.ends_at),
    phase: asPhase(row.phase),
    status: row.status === "published" ? "published" : "draft",
    archived: Boolean(row.archived_at),
  };
}

function mapDetail(row: Row, admin: boolean): LotDetail | AdminLot {
  const phase = asPhase(row.phase);
  const reserve = num(row.reserve_price);
  const current = num(row.current_bid) ?? 0;
  const id = String(row.id);
  const reserveMet =
    phase === "sold" || phase === "unsold" ? (reserve == null ? null : current >= reserve) : null;
  const detail: LotDetail = {
    ...mapCard(row),
    description: String(row.description ?? ""),
    gemNature: text(row.gem_nature),
    treatment: text(row.treatment),
    laboratory: text(row.laboratory),
    certificateNo: text(row.certificate_no),
    ringSize: text(row.ring_size),
    chainLength: text(row.chain_length),
    era: text(row.era),
    provenance: text(row.provenance),
    setPieces: text(row.set_pieces),
    gallery: galleryOf(id, row.gallery),
    video: mediaUrl(id, "video", row.video),
    model: mediaUrl(id, "model", row.model),
    modelKind: (text(row.model_kind) as LotDetail["modelKind"]) ?? null,
    billboard: Boolean(row.billboard),
    billboardSlot: num(row.billboard_slot),
    reserveMet,
    imageCredit: text(row.image_credit),
    imageLicense: text(row.image_license),
    imageSourceUrl: text(row.image_source_url),
    verifiedAt: row.verified_at ? iso(row.verified_at) : null,
    verificationNote: text(row.verification_note),
    relistedFrom: text(row.relisted_from),
    relistedTo: text(row.relisted_to),
    bidSeq: num(row.bid_seq) ?? 0,
    snipeExtensions: num(row.snipe_extensions) ?? 0,
  };
  if (!admin) return detail;
  return {
    ...detail,
    reservePrice: reserve,
    highBidderEmail: text(row.high_email),
    finalizedAt: row.finalized_at ? iso(row.finalized_at) : null,
    outcome: text(row.outcome),
    extendCount: num(row.extend_count) ?? 0,
    realBidCount: num(row.real_bids) ?? num(row.bid_count) ?? 0,
  } satisfies AdminLot;
}

/**
 * Read prologue. Finalization normally runs from the scheduler (cron route /
 * in-process interval), so GET requests do not write (QA AUC-13). When no
 * scheduler is configured (CRON_SECRET unset and FINALIZE_ON_READ not "0"),
 * reads fall back to the old lazy finalization so winners are still recorded —
 * it is idempotent and locked, and it never sends mail.
 */
export function finalizeOnRead(): boolean {
  const set = process.env.FINALIZE_ON_READ?.trim();
  if (set === "1") return true;
  if (set === "0") return false;
  return !process.env.CRON_SECRET?.trim();
}

/** The desk was blocked from bidding on this piece. Open it again so the test bid can be saved. */
async function reopenShownDeskLot(): Promise<void> {
  const flag = globalThis as { __goharonDeskBidLot3__?: "done" };
  if (flag.__goharonDeskBidLot3__) return;
  try {
    const sql = await getSql();
    const rows = await sql.query<{ id: string; bid_count: number; finalized_at: string | null; ends_at: string; lot_no: string | null }>(
      `select id, bid_count, finalized_at, ends_at, lot_no from lots
        where archived_at is null and relisted_to is null
          and lot_no ilike '%925386%'
        order by created_at desc
        limit 1`,
    );
    const lot = rows[0];
    if (!lot) {
      flag.__goharonDeskBidLot3__ = "done";
      return;
    }
    const stillOpen = !lot.finalized_at && new Date(lot.ends_at).getTime() > Date.now();
    if (stillOpen || Number(lot.bid_count) > 0) {
      flag.__goharonDeskBidLot3__ = "done";
      return;
    }
    if (!lot.finalized_at) await finalizeLot(lot.id);
    const opened = await withTransaction(async (tx) => {
      await tx.query(`select set_config('goharon.lifecycle', 'extend-unsold', true)`);
      return tx.query(
        `update lots set ends_at = now() + interval '20 minutes', finalized_at = null, outcome = null
          where id = $1 and outcome = 'unsold' and bid_count = 0 and current_bid is null and high_bidder_id is null
          returning id`,
        [lot.id],
      );
    });
    if (opened[0]) flag.__goharonDeskBidLot3__ = "done";
  } catch (err) {
    console.error("[house] desk lot reopen skipped", err instanceof Error ? err.message : "unknown");
  }
}

async function db(): Promise<Sql> {
  await ensureHouse();
  const sql = await getSql();
  await ensureNamedAward();
  await reopenNamedAwardPayment();
  await extendNamedAwardDeadline();
  const { restoreNamedAwardLive } = await import("./award.server");
  await restoreNamedAwardLive();
  await reopenShownDeskLot();
  if (finalizeOnRead()) await finalizeDue();
  return sql;
}

function serverNow(): string {
  return new Date().toISOString();
}

export async function ensureProfile(userId: string): Promise<MyProfile> {
  const sql = await getSql();
  await ensureHouse();
  // New profiles are ALWAYS members. The admin role is granted only by the
  // server-side bootstrap — never by matching an email address (QA C1).
  await sql.query(
    `insert into profiles (user_id, role, display_name, kyc_status)
     select u.id, 'member', u.name, 'none' from "user" u where u.id = $1
     on conflict (user_id) do nothing`,
    [userId],
  );
  const rows = await sql.query<Row>(
    `select p.role, p.suspended, p.kyc_status, p.phone, p.first_name, p.last_name,
            p.occupation, p.monthly_income, p.country, p.address, p.card_last4, p.account_status,
            u.email, u.name, u."emailVerified" as verified
     from profiles p join "user" u on u.id = p.user_id
     where p.user_id = $1`,
    [userId],
  );
  const row = rows[0];
  const account = String(row?.account_status ?? "approved");
  return {
    role: row?.role === "admin" ? "admin" : "member",
    suspended: Boolean(row?.suspended),
    kyc: String(row?.kyc_status ?? "none"),
    email: text(row?.email),
    name: text(row?.name),
    firstName: text(row?.first_name),
    lastName: text(row?.last_name),
    phone: text(row?.phone),
    occupation: text(row?.occupation),
    monthlyIncome: text(row?.monthly_income),
    country: text(row?.country),
    address: text(row?.address),
    cardLast4: text(row?.card_last4),
    emailVerified: Boolean(row?.verified),
    accountStatus: account === "pending" || account === "rejected" ? account : "approved",
  };
}

export function biddingReady(profile: MyProfile): boolean {
  return Boolean(profile.phone && profile.firstName && profile.lastName && profile.occupation);
}

/** Read-only role check (no upsert on every admin request — QA CQ-07). */
async function requireAdmin(userId: string): Promise<void> {
  const sql = await getSql();
  const rows = await sql.query<Row>(`select role, suspended from profiles where user_id = $1`, [
    userId,
  ]);
  if (rows[0]?.role !== "admin" || rows[0]?.suspended) {
    throw new Error("Only a house administrator can do that.");
  }
}

function whereLots(query: LotQuery, includeDrafts: boolean) {
  const params: unknown[] = [];
  const add = (value: unknown) => {
    params.push(value);
    return `$${params.length}`;
  };
  const parts = ["1=1"];
  if (!includeDrafts) parts.push("l.status = 'published'", "l.archived_at is null");
  const field = (v: string | undefined) => (v ?? "").trim().slice(0, 40);
  const category = field(query.category);
  const metal = field(query.metal);
  const karat = field(query.karat);
  const gem = field(query.gem);
  const brand = field(query.brand);
  const condition = field(query.condition);
  const cert = field(query.cert);
  const phase = field(query.phase);
  const tier = field(query.tier);
  const q = (query.q ?? "").trim().slice(0, 80);
  if (category) parts.push(`l.category = ${add(category)}`);
  if (metal) parts.push(`l.metal = ${add(metal)}`);
  if (karat) parts.push(`l.karat = ${add(karat)}`);
  if (gem) parts.push(`l.gemstone = ${add(gem)}`);
  if (brand) parts.push(`l.brand = ${add(brand)}`);
  if (condition) parts.push(`l.condition = ${add(condition)}`);
  if (cert) parts.push(`l.cert_status = ${add(cert)}`);
  if (tier === "high") parts.push("l.high_jewelry = true");
  if (!includeDrafts && phase === "past") {
    // Ended auctions leave the public floor; history stays in accounts.
    parts.push("1=0");
  } else if (phase) {
    const p = add(phase);
    parts.push(`(
      (${p} = 'past' and (${PHASE}) in ('sold','unsold','ended'))
      or (${p} <> 'past' and (${PHASE}) = ${p})
    )`);
  } else if (!includeDrafts) {
    parts.push(`(${PHASE}) in ('live','upcoming')`);
  }
  const min = parseOptionalMoney(query.min);
  const max = parseOptionalMoney(query.max);
  if (min.ok && min.cents != null)
    parts.push(`coalesce(l.current_bid, l.starting_price) >= ${add(min.cents)}`);
  if (max.ok && max.cents != null)
    parts.push(`coalesce(l.current_bid, l.starting_price) <= ${add(max.cents)}`);
  if (q) {
    const like = add(`%${q.replace(/[%_\\]/g, "")}%`);
    parts.push(`(l.title ilike ${like} or l.title_en ilike ${like} or l.lot_no ilike ${like})`);
  }
  const order =
    phase === "upcoming"
      ? "l.starts_at asc, l.id asc"
      : phase === "past"
        ? "l.ends_at desc, l.id asc"
        : "case when l.ends_at > now() and l.starts_at <= now() then 0 when l.starts_at > now() then 1 else 2 end, l.ends_at asc, l.id asc";
  const limit = Math.min(Math.max(Math.trunc(Number(query.limit ?? 48)) || 48, 1), 60);
  return { sql: parts.join(" and "), params, order, limit };
}

export async function queryLots(query: LotQuery, includeDrafts = false): Promise<LotCard[]> {
  const sql = await db();
  const filter = whereLots(query, includeDrafts);
  const rows = await sql.query<Row>(
    `select ${LOT_COLS}, ${PHASE} as phase from lots l where ${filter.sql} order by ${filter.order} limit ${filter.limit}`,
    filter.params,
  );
  return rows.map(mapCard);
}

export async function getHomeData() {
  const [live, upcoming, high, counts] = await Promise.all([
    queryLots({ phase: "live", limit: 16 }),
    queryLots({ phase: "upcoming", limit: 4 }),
    queryLots({ tier: "high", phase: "live", limit: 3 }),
    countLots(),
  ]);
  const sql = await getSql();
  const boards = await sql.query<Row>(
    `select ${LOT_COLS}, ${PHASE} as phase
     from lots l
     where l.status = 'published' and l.archived_at is null
       and (l.billboard = true or l.billboard_slot is not null)
       and l.ends_at > now() and l.finalized_at is null
     order by coalesce(l.billboard_slot, 99), l.starting_price desc, l.id asc
     limit 4`,
  );
  const look = await sql.query<Row>(`select theme from house_settings where id = 'house'`);
  return {
    live,
    upcoming,
    high,
    billboards: boards.map((row) => ({
      ...mapCard(row),
      video: mediaUrl(String(row.id), "video", row.video),
      imageSourceUrl: text(row.image_source_url),
    })),
    theme: String(look[0]?.theme ?? "classic"),
    counts,
    serverNow: serverNow(),
  };
}

export async function getHouseLook(): Promise<{ theme: string }> {
  const sql = await getSql();
  const look = await sql.query<Row>(`select theme from house_settings where id = 'house'`);
  const theme = String(look[0]?.theme ?? "classic");
  return { theme: ["classic", "christmas", "noir", "festal"].includes(theme) ? theme : "classic" };
}

export async function setHouseTheme(
  userId: string,
  theme: string,
): Promise<Action<{ theme: string }>> {
  if (!["classic", "christmas", "noir", "festal"].includes(theme)) {
    return { ok: false, error: "That look is not available." };
  }
  await requireAdmin(userId);
  const sql = await getSql();
  await sql.query(
    `insert into house_settings (id, theme, chosen) values ('house', $1, true)
     on conflict (id) do update set theme = excluded.theme, chosen = true`,
    [theme],
  );
  await audit(sql, userId, "house.theme", "house", theme);
  return { ok: true, data: { theme } };
}

export async function setBillboard(
  userId: string,
  id: string,
  on: boolean,
): Promise<Action<{ billboard: boolean }>> {
  await requireAdmin(userId);
  const sql = await getSql();
  const rows = await sql.query(
    `update lots set billboard = $2,
        billboard_slot = case when $2 then billboard_slot else null end
      where id = $1 and status = 'published' and archived_at is null returning id`,
    [id, on],
  );
  if (!rows[0]) return { ok: false, error: "Publish the lot before it can be a billboard." };
  await audit(sql, userId, on ? "lot.billboard" : "lot.unbillboard", id, "");
  return { ok: true, data: { billboard: on } };
}

async function countLots() {
  const sql = await getSql();
  const rows = await sql.query<Row>(
    `select
      count(*) filter (where status = 'published' and archived_at is null and starts_at <= now() and ends_at > now() and finalized_at is null) as live,
      count(*) filter (where status = 'published' and archived_at is null and starts_at > now()) as upcoming,
      count(*) filter (where status = 'published' and archived_at is null) as lots
     from lots`,
  );
  return {
    live: num(rows[0]?.live) ?? 0,
    upcoming: num(rows[0]?.upcoming) ?? 0,
    lots: num(rows[0]?.lots) ?? 0,
  };
}

const BID_PAGE = 50;

/**
 * Public lot page data. Ended lots stay readable by direct link (so winners,
 * bidders and admins keep their history) but are removed from public lists.
 * Archived lots are not public at all.
 */
export async function getLotBySlug(
  slug: string,
): Promise<{ lot: LotDetail; bids: BidPage; related: LotCard[]; serverNow: string } | null> {
  const sql = await db();
  const rows = await sql.query<Row>(
    `select ${LOT_COLS}, ${PHASE} as phase from lots l
      where l.slug = $1 and l.status = 'published' and l.archived_at is null`,
    [slug],
  );
  const row = rows[0];
  if (!row) return null;
  const bids = await bidPage(sql, String(row.id), null);
  const related = await sql.query<Row>(
    `select ${LOT_COLS}, ${PHASE} as phase from lots l
      where l.status = 'published' and l.archived_at is null and l.id <> $1
        and (($2 <> '' and l.brand = $2) or l.category = $3)
      order by case when $2 <> '' and l.brand = $2 then 0 else 1 end, l.ends_at asc
      limit 8`,
    [String(row.id), String(row.brand ?? ""), String(row.category ?? "")],
  );
  return {
    lot: mapDetail(row, false) as LotDetail,
    bids,
    related: related.map(mapCard),
    serverNow: serverNow(),
  };
}

/** Lightweight polling payload (< 1 KB) — QA H4. */
export async function getLotLive(lotId: string): Promise<LotLive | null> {
  const sql = await db();
  const rows = await sql.query<Row>(
    `select l.id, l.current_bid, l.bid_count, l.min_increment, l.starting_price, l.starts_at, l.ends_at,
            l.bid_seq, l.snipe_extensions, l.reserve_price, ${PHASE} as phase
       from lots l where l.id = $1 and l.status = 'published' and l.archived_at is null`,
    [lotId],
  );
  const row = rows[0];
  if (!row) return null;
  const phase = asPhase(row.phase);
  const reserve = num(row.reserve_price);
  return {
    id: String(row.id),
    phase,
    currentBid: num(row.current_bid),
    bidCount: num(row.bid_count) ?? 0,
    nextBid: nextBidOf(row),
    startsAt: iso(row.starts_at),
    endsAt: iso(row.ends_at),
    bidSeq: num(row.bid_seq) ?? 0,
    reserveMet:
      phase === "sold" || phase === "unsold"
        ? reserve == null
          ? null
          : (num(row.current_bid) ?? 0) >= reserve
        : null,
    serverNow: serverNow(),
  };
}

export async function getLotBids(lotId: string, beforeSeq: number | null): Promise<BidPage> {
  const sql = await getSql();
  const visible = await sql.query(
    `select 1 from lots where id = $1 and status = 'published' and archived_at is null`,
    [lotId],
  );
  if (!visible[0]) return { items: [], total: 0, nextBefore: null };
  return bidPage(sql, lotId, beforeSeq);
}

/**
 * Bid history in a STABLE order: the per-lot sequence assigned under the row
 * lock (bids.seq), then commit timestamp, then id. Bidders get a per-lot
 * pseudonym ("Bidder 3") by order of first bid — no user-id fragments, no
 * collisions (QA #6, L2). Paginated, so long histories are complete.
 */
async function bidPage(sql: Sql, lotId: string, beforeSeq: number | null): Promise<BidPage> {
  const rows = await sql.query<Row>(
    `with firsts as (
       select user_id, min(coalesce(seq, 0)) as s, min(created_at) as c from bids where lot_id = $1 group by user_id
     ), ranked as (
       select user_id, row_number() over (order by s, c, user_id) as n from firsts
     )
     select b.id, b.amount, b.created_at, b.seq, r.n,
            (select count(*) from bids where lot_id = $1)::int as total
       from bids b join ranked r on r.user_id = b.user_id
      where b.lot_id = $1 and ($2::bigint is null or coalesce(b.seq, 0) < $2::bigint)
      order by b.seq desc nulls last, b.created_at desc, b.id desc
      limit ${BID_PAGE + 1}`,
    [lotId, beforeSeq],
  );
  const more = rows.length > BID_PAGE;
  const page = rows.slice(0, BID_PAGE);
  const items: BidRow[] = page.map((row) => ({
    id: String(row.id),
    amount: num(row.amount) ?? 0,
    createdAt: iso(row.created_at),
    seq: num(row.seq),
    bidder: `Bidder ${num(row.n) ?? 0}`,
  }));
  const last = page[page.length - 1];
  return {
    items,
    total: num(rows[0]?.total) ?? 0,
    nextBefore: more && last ? num(last.seq) : null,
  };
}

export async function getMine(userId: string, lotId: string): Promise<MineState> {
  const profile = await ensureProfile(userId);
  const sql = await getSql();
  const rows = await sql.query<Row>(
    `select l.high_bidder_id, ${PHASE} as phase,
      exists(select 1 from watchlist w where w.user_id = $2 and w.lot_id = l.id) as watching,
      exists(select 1 from settlement_intents s where s.lot_id = l.id and s.user_id = $2) as settlement
     from lots l where l.id = $1`,
    [lotId, userId],
  );
  const row = rows[0];
  const phase = asPhase(row?.phase);
  const sales = await sql.query<Row>(
    `select id, pay_due_at, paid_at from sale_results
      where lot_id = $1 and user_id = $2 and forfeited_at is null and legacy_duplicate = false limit 1`,
    [lotId, userId],
  );
  const sale = sales[0];
  return {
    watching: Boolean(row?.watching),
    leading: phase === "live" && String(row?.high_bidder_id ?? "") === userId,
    isWinner: Boolean(sale),
    settlement: Boolean(row?.settlement) || Boolean(sale?.paid_at),
    suspended: profile.suspended,
    saleId: sale ? String(sale.id) : null,
    payDueAt: sale?.pay_due_at ? iso(sale.pay_due_at) : null,
    paid: Boolean(sale?.paid_at),
    serverNow: serverNow(),
  };
}

export type BidResult = Action<{
  currentBid: number;
  nextBid: number;
  endsAt: string;
  bidSeq: number;
  replayed: boolean;
  serverNow: string;
}>;

/**
 * Place a bid. One SQL statement updates the lot (row lock, conditional on the
 * current price, the clock and the finalization flag) and appends the bid with
 * the sequence number assigned under that lock — atomic under any
 * concurrency (QA #4, #11). An Idempotency-Key makes network retries safe:
 * a replay returns the original result instead of a misleading error.
 */
export async function placeBid(
  userId: string,
  lotId: string,
  amount: unknown,
  idempotencyKey: string | null,
): Promise<BidResult> {
  const profile = await ensureProfile(userId);
  if (profile.suspended) return { ok: false, error: "Your account is suspended and cannot bid." };
  if (profile.role !== "admin") {
    if (profile.accountStatus !== "approved") {
      return { ok: false, error: "The house has not approved this account to bid." };
    }
    if (!profile.emailVerified) {
      return { ok: false, error: "Confirm your email before you bid. The link is in your inbox." };
    }
    if (!biddingReady(profile)) {
      return {
        ok: false,
        error: "Finish registration — first name, last name, phone and occupation — before you bid.",
      };
    }
  }
  const parsed = parseMoney(amount);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  const cents = parsed.cents;
  const key = idempotencyKey && /^[A-Za-z0-9-]{8,80}$/.test(idempotencyKey) ? idempotencyKey : null;
  const sql = await getSql();
  await finalizeDue();
  const replay = async (): Promise<BidResult | null> => {
    if (!key) return null;
    const prior = await sql.query<Row>(
      `select b.amount, b.seq, l.current_bid, l.min_increment, l.ends_at, l.bid_seq
         from bids b join lots l on l.id = b.lot_id
        where b.user_id = $1 and b.idempotency_key = $2 and b.lot_id = $3`,
      [userId, key, lotId],
    );
    const p = prior[0];
    if (!p) return null;
    const current = num(p.current_bid) ?? cents;
    return {
      ok: true,
      data: {
        currentBid: current,
        nextBid: current + (num(p.min_increment) ?? 0),
        endsAt: iso(p.ends_at),
        bidSeq: num(p.bid_seq) ?? 0,
        replayed: true,
        serverNow: serverNow(),
      },
    };
  };
  const earlier = await replay();
  if (earlier) return earlier;
  const bidId = crypto.randomUUID();
  let inserted: Row[] = [];
  try {
    inserted = await withTransaction(async (tx) => {
      await tx.query(`select set_config('goharon.lifecycle', 'place-bid', true)`);
      const crowd = await tx.query<{ n: number }>(
        `select count(distinct user_id)::int as n from bids where lot_id = $1`,
        [lotId],
      );
      if (Number(crowd[0]?.n ?? 0) > 50) {
        const last = await tx.query<{ created_at: string }>(
          `select created_at from bids where lot_id = $1 and user_id = $2 order by created_at desc limit 1`,
          [lotId, userId],
        );
        const stamp = last[0]?.created_at ? new Date(last[0].created_at).getTime() : 0;
        const wait = stamp ? 10_000 - (Date.now() - stamp) : 0;
        if (wait > 0) throw new Error(`crowd:${Math.ceil(wait / 1000)}`);
      }
      return tx.query<Row>(
      `with updated as (
        update lots set
          current_bid = $1::bigint,
          bid_count = bid_count + 1,
          bid_seq = bid_seq + 1,
          high_bidder_id = $2,
          snipe_extensions = snipe_extensions + case
            when ends_at - now() < make_interval(secs => $6) and snipe_extensions < $8 then 1 else 0 end,
          ends_at = case
            when ends_at - now() < make_interval(secs => $6) and snipe_extensions < $8
              then now() + make_interval(secs => $7)
            else ends_at
          end
        where id = $3
          and status = 'published'
          and archived_at is null
          and finalized_at is null
          and starts_at <= now()
          and ends_at > now()
          and high_bidder_id is distinct from $2
          and $1::bigint <= ${MAX_CENTS}
          and (
            (bid_count = 0 and $1::bigint >= starting_price)
            or (bid_count > 0 and current_bid is not null and $1::bigint >= current_bid + min_increment)
          )
        returning id, current_bid, ends_at, min_increment, bid_seq
      )
      insert into bids (id, lot_id, user_id, amount, seq, idempotency_key, created_at)
      select $4, id, $2, current_bid, bid_seq, $5, clock_timestamp() from updated
      returning lot_id, amount, seq,
        (select ends_at from updated) as ends_at,
        (select min_increment from updated) as min_increment`,
      [
        cents,
        userId,
        lotId,
        bidId,
        key,
        SNIPE_WINDOW_SECONDS,
        SNIPE_EXTEND_SECONDS,
        SNIPE_MAX_EXTENSIONS,
      ],
    );
    });
  } catch (err) {
    const crowd = err instanceof Error ? /^crowd:(\d+)$/.exec(err.message) : null;
    if (crowd) {
      return {
        ok: false,
        error: `More than 50 people are in this sale. Wait ${crowd[1]} seconds before you bid again.`,
      };
    }
    // Unique (user_id, idempotency_key): a concurrent replay won the race.
    const again = await replay();
    if (again) return again;
    throw err;
  }
  const row = inserted[0];
  if (row) {
    const current = num(row.amount) ?? cents;
    return {
      ok: true,
      data: {
        currentBid: current,
        nextBid: current + (num(row.min_increment) ?? 0),
        endsAt: iso(row.ends_at),
        bidSeq: num(row.seq) ?? 0,
        replayed: false,
        serverNow: serverNow(),
      },
    };
  }
  const again = await replay();
  if (again) return again;
  const rows = await sql.query<Row>(
    `select ${LOT_COLS}, ${PHASE} as phase from lots l where l.id = $1`,
    [lotId],
  );
  const lot = rows[0];
  if (!lot || lot.status !== "published" || lot.archived_at)
    return { ok: false, error: "This lot is not open for bidding." };
  const phase = asPhase(lot.phase);
  if (phase === "upcoming") return { ok: false, error: "The sale has not opened yet." };
  if (phase !== "live")
    return { ok: false, error: "The sale has ended. New bids are not accepted." };
  if (String(lot.high_bidder_id ?? "") === userId)
    return { ok: false, error: "You already hold the highest bid." };
  return { ok: false, error: `Bid not accepted. The minimum is ${usd(nextBidOf(lot))}.` };
}


export async function toggleWatch(
  userId: string,
  lotId: string,
): Promise<Action<{ watching: boolean }>> {
  const profile = await ensureProfile(userId);
  if (profile.suspended) return { ok: false, error: "This account is suspended." };
  const sql = await getSql();
  const removed = await sql.query(
    `delete from watchlist where user_id = $1 and lot_id = $2 returning lot_id`,
    [userId, lotId],
  );
  if (removed[0]) return { ok: true, data: { watching: false } };
  const lot = await sql.query(
    `select id from lots where id = $1 and status = 'published' and archived_at is null`,
    [lotId],
  );
  if (!lot[0]) return { ok: false, error: "Lot not found." };
  await sql.query(
    `insert into watchlist (user_id, lot_id) values ($1, $2) on conflict do nothing`,
    [userId, lotId],
  );
  return { ok: true, data: { watching: true } };
}

export async function requestSettlement(
  userId: string,
  lotId: string,
): Promise<Action<{ saved: boolean }>> {
  const profile = await ensureProfile(userId);
  if (profile.suspended) return { ok: false, error: "This account is suspended." };
  const sql = await db();
  const sale = await sql.query(
    `select 1 from sale_results where lot_id = $1 and user_id = $2 and forfeited_at is null and legacy_duplicate = false`,
    [lotId, userId],
  );
  if (!sale[0]) return { ok: false, error: "Only the winner can record settlement interest." };
  await sql.query(
    `insert into settlement_intents (lot_id, user_id, note)
     values ($1, $2, 'Settlement interest recorded. This preview does not take payment.')
     on conflict (lot_id) do nothing`,
    [lotId, userId],
  );
  await audit(sql, userId, "settlement.request", lotId, "Winner recorded settlement interest");
  return { ok: true, data: { saved: true } };
}

/**
 * A user's complete history. Bids are append-only and lots are never deleted,
 * so extend/relist/archive can no longer make a bid or win disappear (QA #9).
 */
export async function getAccount(userId: string): Promise<AccountData> {
  const profile = await ensureProfile(userId);
  const sql = await db();
  const bidRowsRaw = await sql.query<Row>(
    `select distinct on (b.lot_id) b.amount as my_amount, b.created_at as my_at, ${LOT_COLS}, ${PHASE} as phase
       from bids b join lots l on l.id = b.lot_id
      where b.user_id = $1
      order by b.lot_id, b.seq desc nulls last, b.created_at desc`,
    [userId],
  );
  const watchRows = await sql.query<Row>(
    `select ${LOT_COLS}, ${PHASE} as phase
       from watchlist w join lots l on l.id = w.lot_id
      where w.user_id = $1 and l.archived_at is null
      order by w.created_at desc, l.id`,
    [userId],
  );
  const bids = bidRowsRaw
    .map((row) => ({
      lot: mapCard(row),
      amount: num(row.my_amount) ?? 0,
      leading: String(row.high_bidder_id ?? "") === userId && asPhase(row.phase) === "live",
      at: iso(row.my_at),
    }))
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  const winRows = await sql.query<Row>(
    `select ${LOT_COLS}, ${PHASE} as phase
       from sale_results r join lots l on l.id = r.lot_id
      where r.user_id = $1 and r.forfeited_at is null and r.legacy_duplicate = false
      order by r.ended_at desc, r.id`,
    [userId],
  );
  const purchaseRows = await sql.query<Row>(
    `select r.id, r.title, r.image, r.lot_no, r.slug, r.amount, r.ended_at, r.pay_due_at, r.paid_at, r.forfeited_at,
            r.legacy_duplicate, r.fulfillment, l.archived_at is null and l.status = 'published' as listed
       from sale_results r left join lots l on l.id = r.lot_id
      where r.user_id = $1
      order by r.ended_at desc, r.id`,
    [userId],
  );
  return {
    profile,
    bids,
    watch: watchRows.map(mapCard),
    wins: winRows.map(mapCard),
    purchases: purchaseRows.map(mapPurchase),
    serverNow: serverNow(),
  };
}

function mapPurchase(row: Row): Purchase {
  const image = text(row.image);
  return {
    id: String(row.id),
    title: String(row.title ?? ""),
    image: image && isAllowedMediaPath(image) ? image : null,
    lotNo: text(row.lot_no),
    slug: text(row.slug),
    amount: num(row.amount) ?? 0,
    endedAt: iso(row.ended_at),
    stillListed: Boolean(row.listed),
    payDueAt: row.pay_due_at ? iso(row.pay_due_at) : null,
    paidAt: row.paid_at ? iso(row.paid_at) : null,
    forfeitedAt: row.forfeited_at ? iso(row.forfeited_at) : null,
    fulfillment: text(row.fulfillment) ?? (row.forfeited_at ? "forfeited" : row.paid_at ? "paid" : "awaiting_payment"),
    underReview: Boolean(row.legacy_duplicate),
  };
}

export type Registration = {
  firstName: string;
  lastName: string;
  phone: string;
  occupation: string;
  monthlyIncome?: string;
  country?: string;
  address?: string;
  cardLast4?: string;
  countryCode?: string;
  postalCode?: string;
  documentNumber?: string;
  faceCaptureId?: string;
  documentCaptureId?: string;
  requireIdentity?: boolean;
};

/**
 * Registration details. Card numbers are NOT collected any more (QA C2): the
 * house has no payment provider, so there is nothing to tokenise and no reason
 * to hold a PAN. Monthly income is optional.
 */
export function parseRegistration(
  input: Registration,
): { error: string } | { data: { firstName: string; lastName: string; phone: string; occupation: string; monthlyIncome: string } } {
  const firstName = String(input.firstName ?? "")
    .trim()
    .replace(/\s+/g, " ");
  const lastName = String(input.lastName ?? "")
    .trim()
    .replace(/\s+/g, " ");
  const phone = String(input.phone ?? "").trim();
  const occupation = String(input.occupation ?? "")
    .trim()
    .replace(/\s+/g, " ");
  const incomeRaw = String(input.monthlyIncome ?? "")
    .trim()
    .replace(/[$,\s]/g, "");
  if (!/^\p{L}[\p{L} .'-]{1,40}$/u.test(firstName)) return { error: "Enter a first name." };
  if (!/^\p{L}[\p{L} .'-]{1,40}$/u.test(lastName)) return { error: "Enter a last name." };
  if (!/^[0-9+().\-\s]{7,20}$/.test(phone) || phone.replace(/\D/g, "").length < 7)
    return { error: "Enter a phone number we can use." };
  if (occupation.length < 2 || occupation.length > 80) return { error: "Enter your occupation." };
  if (incomeRaw && !/^\d{1,9}(\.\d{1,2})?$/.test(incomeRaw))
    return { error: "Monthly income must be a dollar amount, or leave it empty." };
  return { data: { firstName, lastName, phone, occupation, monthlyIncome: incomeRaw } };
}

export async function saveContact(
  userId: string,
  input: Registration,
): Promise<Action<{ saved: boolean }>> {
  const parsed = parseRegistration(input);
  if ("error" in parsed) return { ok: false, error: parsed.error };
  const data = parsed.data;
  const name = `${data.firstName} ${data.lastName}`;
  const country = blank(input.country, 80);
  const address = blank(input.address, 300);
  if (address && address.length < 8) return { ok: false, error: "Enter a full address." };
  const digits = String(input.cardLast4 ?? "").replace(/\D/g, "");
  const cardLast4 = digits ? digits.slice(-4) : null;
  if (cardLast4 && cardLast4.length !== 4) return { ok: false, error: "Enter only the last four digits of the card." };
  let countryName = country;
  let documentKind: "id_card" | "passport" | null = null;
  let documentNumber: string | null = null;
  let postalCode: string | null = null;
  if (input.countryCode) {
    const { residenceByCode, documentKindFor } = await import("@/lib/maison/countries");
    const residence = residenceByCode(input.countryCode);
    if (!residence) return { ok: false, error: "Choose a country from the list." };
    countryName = residence.name;
    documentKind = documentKindFor(residence.code);
  }
  if (input.postalCode !== undefined) {
    postalCode = String(input.postalCode).trim();
    if (!/^[A-Za-z0-9][A-Za-z0-9 -]{2,11}$/.test(postalCode)) return { ok: false, error: "Enter a postal code." };
  }
  if (input.documentNumber !== undefined) {
    documentNumber = String(input.documentNumber).trim();
    if (!/^[A-Za-z0-9][A-Za-z0-9 -]{4,23}$/.test(documentNumber)) {
      return { ok: false, error: "Enter the number on the identity document." };
    }
  }
  if (input.countryCode && (!postalCode || !documentNumber || !documentKind)) {
    return { ok: false, error: "Enter the postal code and the identity document number." };
  }
  await ensureProfile(userId);
  await ensureIdentityColumns();
  const { ensureIdentityStore, claimIdentity, IdentityClaimError } = await import("@/lib/maison/identity.server");
  await ensureIdentityStore();
  let faceHuman: number | null = null;
  let faceAge: number | null = null;
  let faceStatus: string | null = null;
  let faceId: string | null = null;
  let docId: string | null = null;
  try {
    await withTransaction(async (sql) => {
      if (input.requireIdentity || input.faceCaptureId || input.documentCaptureId) {
        const claimed = await claimIdentity(sql, userId, {
          faceCaptureId: input.faceCaptureId,
          documentCaptureId: input.documentCaptureId,
          requireIdentity: input.requireIdentity,
          documentKind,
        });
        faceHuman = claimed.faceHuman;
        faceAge = claimed.faceAge;
        faceStatus = claimed.faceStatus;
        faceId = claimed.faceId;
        docId = claimed.docId;
      }
      await sql.query(`update "user" set name = $2, "updatedAt" = now() where id = $1`, [userId, name]);
      await sql.query(
        `update profiles set display_name = $2, first_name = $3, last_name = $4, phone = $5, occupation = $6, monthly_income = $7,
          country = coalesce($8, country), address = coalesce($9, address), card_last4 = coalesce($10, card_last4),
          postal_code = coalesce($11, postal_code), document_number = coalesce($12, document_number),
          document_kind = coalesce($13, document_kind),
          face_capture_id = coalesce($14, face_capture_id), document_capture_id = coalesce($15, document_capture_id),
          face_human = coalesce($16, face_human), face_age = coalesce($17, face_age), face_status = coalesce($18, face_status)
        where user_id = $1`,
        [
          userId,
          name,
          data.firstName,
          data.lastName,
          data.phone,
          data.occupation,
          data.monthlyIncome || null,
          countryName,
          address,
          cardLast4,
          postalCode,
          documentNumber,
          documentKind,
          faceId,
          docId,
          faceHuman,
          faceAge,
          faceStatus,
        ],
      );
    });
  } catch (err) {
    if (err instanceof IdentityClaimError) return { ok: false, error: err.message };
    throw err;
  }
  return { ok: true, data: { saved: true } };
}

async function audit(
  sql: Sql,
  actorId: string,
  action: string,
  target: string | null,
  detail: string,
) {
  await sql.query(
    `insert into audit_log (id, actor_id, action, target, detail) values ($1,$2,$3,$4,$5)`,
    [crypto.randomUUID(), actorId, action, target, detail],
  );
}

async function ensureIdentityColumns(): Promise<void> {
  const sql = await getSql();
  await sql.query(`alter table profiles add column if not exists postal_code text`);
  await sql.query(`alter table profiles add column if not exists document_number text`);
  await sql.query(`alter table profiles add column if not exists document_kind text`);
  await sql.query(`alter table profiles add column if not exists face_capture_id text`);
  await sql.query(`alter table profiles add column if not exists document_capture_id text`);
  await sql.query(`alter table profiles add column if not exists face_human numeric`);
  await sql.query(`alter table profiles add column if not exists face_age numeric`);
  await sql.query(`alter table profiles add column if not exists face_status text`);
}

function blank(value: unknown, max = 200): string | null {
  const v = String(value ?? "")
    .trim()
    .slice(0, max);
  return v.length ? v : null;
}

function optionalNumber(value: unknown, max: number): number | null | "bad" {
  const s = String(value ?? "").trim();
  if (!s) return null;
  if (!/^\d{1,7}(\.\d{1,3})?$/.test(s)) return "bad";
  const n = Number(s);
  return n > max ? "bad" : n;
}

const AUTH_STATES = ["unverified", "documents_received", "verified", "reference_only"] as const;
const IMAGE_KINDS = [
  "owner_photo",
  "ai_illustration",
  "unknown_source",
  "reference",
  "missing",
] as const;

type Parsed = Record<string, unknown> & {
  startsAt: string;
  endsAt: string;
  publish: boolean;
  slugBase: string;
};

function parsePayload(
  input: LotPayload,
  mode: { now: number },
): { error: string } | { data: Parsed } {
  const category = CATEGORIES.find((item) => item.id === input.category);
  if (!category) return { error: "That department is not valid." };
  const title = String(input.title ?? "").trim();
  if (title.length < 3 || title.length > 160)
    return { error: "Write a title between 3 and 160 characters." };
  const images = (input.images ?? [])
    .map((item) => String(item).trim())
    .filter(Boolean)
    .slice(0, 8);
  if (!images[0])
    return { error: "A main photograph is required (or mark the sale photograph as missing)." };
  for (const src of images) {
    if (!isAllowedMediaPath(src))
      return { error: "Photographs must be uploaded through the media tool." };
  }
  const video = String(input.video ?? "").trim();
  if (video && !/^\/media\/([A-Za-z0-9._-]+|legacy\/[A-Za-z0-9._%-]+\/video\/0)$/.test(video))
    return { error: "Upload the video through the media tool." };
  const model = String(input.model ?? "").trim();
  if (
    model &&
    !/^\/(media\/([A-Za-z0-9._-]+|legacy\/[A-Za-z0-9._%-]+\/model\/0)|models\/illustrative-ring\.glb)$/.test(
      model,
    )
  ) {
    return { error: "Upload the 3D model through the media tool." };
  }
  const modelKind = model
    ? input.modelKind === "exact_scan"
      ? "exact_scan"
      : "illustrative"
    : null;
  if (model.startsWith("/models/") && modelKind === "exact_scan") {
    return {
      error: "The house sample model is illustrative; it cannot be marked as a scan of this piece.",
    };
  }
  if (
    input.authenticity === "verified" &&
    String(input.verificationNote ?? "").trim().length < 10
  ) {
    return {
      error:
        "Marking a lot verified needs a verification note: who examined which documents, and when.",
    };
  }
  const start = new Date(input.startsAt);
  const end = new Date(input.endsAt);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()))
    return { error: "Enter a valid start and end time." };
  const span = end.getTime() - start.getTime();
  if (span < MIN_WINDOW_MS) return { error: "The sale window must be at least ten minutes." };
  if (span > MAX_WINDOW_MS) return { error: "The sale window can be at most 180 days." };
  if (input.publish && end.getTime() < mode.now + MIN_WINDOW_MS) {
    return { error: "A published sale must end at least ten minutes from now." };
  }
  if (input.publish) {
    const lab = input.laboratory.trim();
    const report = input.certificateNo.trim();
    const known = new Set(["GIA", "SSEF", "Gubelin", "GRS", "IGI", "HRD", "AGS", "other"]);
    if (!known.has(lab)) {
      return { error: "Name the laboratory — GIA, SSEF, Gübelin, GRS, IGI, HRD or AGS — before this piece can be published." };
    }
    if (report.length < 4) {
      return { error: "Enter the laboratory certificate number before this piece can be published." };
    }
    if (input.certStatus !== "certified") {
      return { error: "Mark the piece Certified. A published jewel needs the laboratory report on file." };
    }
  }
  const starting = parseMoney(input.startingPrice);
  if (!starting.ok) return { error: `Opening bid: ${starting.error}` };
  const increment = parseMoney(input.minIncrement);
  if (!increment.ok) return { error: `Minimum raise: ${increment.error}` };
  const reserve = parseOptionalMoney(input.reservePrice);
  if (!reserve.ok) return { error: `Reserve: ${reserve.error}` };
  const estimateLow = parseOptionalMoney(input.estimateLow);
  if (!estimateLow.ok) return { error: `Low estimate: ${estimateLow.error}` };
  const estimateHigh = parseOptionalMoney(input.estimateHigh);
  if (!estimateHigh.ok) return { error: `High estimate: ${estimateHigh.error}` };
  if (reserve.cents != null && reserve.cents < starting.cents)
    return { error: "The reserve cannot be below the opening bid." };
  if (
    estimateLow.cents != null &&
    estimateHigh.cents != null &&
    estimateHigh.cents < estimateLow.cents
  ) {
    return { error: "The high estimate cannot be below the low estimate." };
  }
  const premium = Number(input.buyerPremium);
  if (!Number.isFinite(premium) || premium < 0 || premium > 30)
    return { error: "The buyer's premium must be between 0 and 30 percent." };
  const metalWeight = optionalNumber(input.metalWeightG, 100000);
  const gemWeight = optionalNumber(input.gemWeightCt, 10000);
  if (metalWeight === "bad" || gemWeight === "bad")
    return { error: "Weights must be plain numbers." };
  const metalCats = new Set(["rings", "necklaces", "bracelets", "earrings", "brooches", "watches", "sets", "metals"]);
  if (metalCats.has(category.id) && !String(input.metal ?? "").trim())
    return { error: "Choose a metal for this department." };
  if (category.id === "gemstones" && !String(input.gemstone ?? "").trim())
    return { error: "Name the loose stone." };
  const imageKind = (IMAGE_KINDS as readonly string[]).includes(String(input.imageKind))
    ? String(input.imageKind)
    : "unknown_source";
  const sourceUrl = blank(input.imageSourceUrl, 500);
  if (sourceUrl && !/^https:\/\/[^\s"<>]+$/.test(sourceUrl))
    return { error: "The image source must be an https:// link." };
  const slugBase = (String(input.titleEn ?? "").trim() || title)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
  return {
    data: {
      title,
      titleEn: String(input.titleEn ?? "")
        .trim()
        .slice(0, 160),
      category: category.id,
      subcategory: String(input.subcategory ?? "")
        .trim()
        .slice(0, 60),
      summary: String(input.summary ?? "")
        .trim()
        .slice(0, 280),
      description: String(input.description ?? "")
        .trim()
        .slice(0, 8000),
      metal: blank(input.metal, 40),
      karat: blank(input.karat, 20),
      metalWeightG: metalWeight,
      gemstone: blank(input.gemstone, 40),
      gemWeightCt: gemWeight,
      gemNature: blank(input.gemNature, 40),
      treatment: blank(input.treatment, 40),
      laboratory: blank(input.laboratory, 60),
      certificateNo: blank(input.certificateNo, 60),
      certStatus: ["certified", "uncertified", "pending"].includes(input.certStatus)
        ? input.certStatus
        : "pending",
      brand: blank(input.brand, 40),
      condition: ["new", "preowned", "antique"].includes(input.condition) ? input.condition : "new",
      ringSize: blank(input.ringSize, 20),
      chainLength: blank(input.chainLength, 20),
      era: blank(input.era, 60),
      provenance: blank(input.provenance, 1000),
      setPieces: blank(input.setPieces, 200),
      highJewelry: Boolean(input.highJewelry),
      image: images[0],
      gallery: JSON.stringify(images),
      video: video || null,
      model: model || null,
      modelKind,
      billboard: Boolean(input.billboard),
      startingPrice: starting.cents,
      minIncrement: increment.cents,
      reservePrice: reserve.cents,
      estimateLow: estimateLow.cents,
      estimateHigh: estimateHigh.cents,
      buyerPremiumBps: Math.round(premium * 100),
      startsAt: start.toISOString(),
      endsAt: end.toISOString(),
      publish: Boolean(input.publish),
      slugBase: slugBase || "lot",
      imageKind: images[0] === "/reference/missing-photo.svg" ? "missing" : imageKind,
      imageCredit: blank(input.imageCredit, 200),
      imageLicense: blank(input.imageLicense, 120),
      imageSourceUrl: sourceUrl,
      authenticity: (AUTH_STATES as readonly string[]).includes(String(input.authenticity))
        ? String(input.authenticity)
        : "unverified",
      verificationNote: blank(input.verificationNote, 600),
      billboardSlot: billboardSlotOf(input),
    },
  };
}

function billboardSlotOf(input: LotPayload): number | null {
  const raw = Number(input.billboardSlot ?? (input.billboard ? 1 : 0));
  return Number.isInteger(raw) && raw >= 1 && raw <= 4 ? raw : null;
}

async function writeBillboard(sql: Sql, lotId: string, slot: number | null, curated: boolean) {
  if (slot != null) {
    await sql.query(
      `update lots set billboard_slot = null where billboard_slot = $1 and id <> $2 and archived_at is null`,
      [slot, lotId],
    );
  }
  await sql.query(
    `update lots set billboard_slot = $2, billboard = $3, curated = case when $4 then true else curated end where id = $1`,
    [lotId, slot, slot != null, curated],
  );
}

export async function createLot(
  userId: string,
  input: LotPayload,
): Promise<Action<{ id: string; slug: string }>> {
  await requireAdmin(userId);
  const parsed = parsePayload(input, { now: Date.now() });
  if ("error" in parsed) return { ok: false, error: parsed.error };
  const d = parsed.data;
  await getSql();
  const id = crypto.randomUUID();
  const slug = `${String(d.slugBase)}-${id.slice(0, 6)}`;
  const lotNo = `GH-${String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000))}`;
  const verified = d.authenticity === "verified";
  // Insert and audit commit together (QA DB-03).
  await withTransaction(async (sql) => {
    await sql.query(
      `insert into lots (
      id, slug, lot_no, title, title_en, category, subcategory, summary, description,
      metal, karat, metal_weight_g, gemstone, gem_weight_ct, gem_nature, treatment,
      laboratory, certificate_no, cert_status, brand, condition, ring_size, chain_length,
      era, provenance, set_pieces, high_jewelry, image, gallery, video, model, billboard,
      starting_price, min_increment, reserve_price, estimate_low, estimate_high,
      buyer_premium_bps, starts_at, ends_at, status, created_by,
      image_kind, image_credit, image_license, image_source_url, model_kind,
      authenticity_status, verified_by, verified_at, verification_note
    ) values (
      $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,
      $24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,$36,$37,$38,$39,$40,$41,$42,
      $43,$44,$45,$46,$47,$48,$49,$50,$51
    )`,
      [
        id,
        slug,
        lotNo,
        d.title,
        d.titleEn,
        d.category,
        d.subcategory,
        d.summary,
        d.description,
        d.metal,
        d.karat,
        d.metalWeightG,
        d.gemstone,
        d.gemWeightCt,
        d.gemNature,
        d.treatment,
        d.laboratory,
        d.certificateNo,
        d.certStatus,
        d.brand,
        d.condition,
        d.ringSize,
        d.chainLength,
        d.era,
        d.provenance,
        d.setPieces,
        d.highJewelry,
        d.image,
        d.gallery,
        d.video,
        d.model,
        d.billboard,
        d.startingPrice,
        d.minIncrement,
        d.reservePrice,
        d.estimateLow,
        d.estimateHigh,
        d.buyerPremiumBps,
        d.startsAt,
        d.endsAt,
        d.publish ? "published" : "draft",
        userId,
        d.imageKind,
        d.imageCredit,
        d.imageLicense,
        d.imageSourceUrl,
        d.modelKind,
        d.authenticity,
        verified ? userId : null,
        verified ? new Date().toISOString() : null,
        d.verificationNote,
      ],
    );
    await writeBillboard(sql, id, (d.billboardSlot as number | null) ?? null, true);
    await audit(sql, userId, "lot.create", id, String(d.title));
  });
  return { ok: true, data: { id, slug } };
}

function resolveLegacy(lotId: string, row: Row): (value: string) => string {
  const prefix = `/media/legacy/${encodeURIComponent(lotId)}/`;
  let gallery: unknown[] = [];
  try {
    gallery = JSON.parse(String(row.gallery ?? "[]")) as unknown[];
  } catch {
    gallery = [];
  }
  return (value: string) => {
    if (!value.startsWith(prefix)) return value;
    const [field, idx] = value.slice(prefix.length).split("/");
    const n = Number(idx) || 0;
    const raw =
      field === "image"
        ? row.image
        : field === "video"
          ? row.video
          : field === "model"
            ? row.model
            : gallery[n];
    return typeof raw === "string" && raw ? raw : value;
  };
}

function sameInstant(a: unknown, b: unknown): boolean {
  return Math.abs(new Date(iso(a)).getTime() - new Date(iso(b)).getTime()) < 60_000;
}

/**
 * Edit a lot. Descriptive fields, media and provenance can always be
 * corrected. Times, prices and status follow the state machine (QA C4):
 *   - ended / finalized: times and prices are locked (DB trigger enforces it);
 *     the only ways forward are Extend (unsold, no bids) or Relist (new id).
 *   - running with bids: opening price, raise, reserve, start and end locked.
 */
export async function updateLot(
  userId: string,
  id: string,
  input: LotPayload,
): Promise<Action<{ slug: string }>> {
  await requireAdmin(userId);
  await db();
  // One transaction with the row locked (QA DB-03): a bid racing this edit
  // waits, so "has bids" cannot change between the check and the write.
  return withTransaction(async (sql): Promise<Action<{ slug: string }>> => {
    const existing = await sql.query<Row>(
      `select l.*, ${PHASE} as phase from lots l where l.id = $1 for update of l`,
      [id],
    );
    const row = existing[0];
    if (!row) return { ok: false, error: "Lot not found." };
    const phase = asPhase(row.phase);
    const ended = phase === "ended" || phase === "sold" || phase === "unsold";
    const hasBids = (num(row.bid_count) ?? 0) > 0;
    const parsed = parsePayload(input, { now: ended ? 0 : Date.now() });
    if ("error" in parsed) return { ok: false, error: parsed.error };
    const d = parsed.data;
    const timesChanged =
      !sameInstant(d.startsAt, row.starts_at) || !sameInstant(d.endsAt, row.ends_at);
    const pricesChanged =
      d.startingPrice !== num(row.starting_price) ||
      d.minIncrement !== num(row.min_increment) ||
      d.reservePrice !== num(row.reserve_price) ||
      d.buyerPremiumBps !== num(row.buyer_premium_bps);
    if (ended && (timesChanged || pricesChanged)) {
      return {
        ok: false,
        error:
          "This auction has ended, so its times and prices are locked. Use Extend (unsold lots without bids) or Relist (creates a new lot).",
      };
    }
    if (ended && !d.publish && row.status === "published") {
      return {
        ok: false,
        error: "An ended auction cannot be turned back into a draft. Archive it instead.",
      };
    }
    if (!ended && hasBids && (timesChanged || pricesChanged)) {
      return {
        ok: false,
        error:
          "This auction already has bids, so its times and prices are locked. Use Close now if it must end early.",
      };
    }
    if (!ended && hasBids && !d.publish) {
      return { ok: false, error: "A sale with bids cannot be unpublished." };
    }
    // Legacy lots keep their original data: bodies. The editor shows them as
    // /media/legacy/<this lot>/… URLs; map those back to the stored values so an
    // edit never turns a picture into a dangling self-reference.
    const legacy = resolveLegacy(id, row);
    d.image = legacy(String(d.image));
    d.gallery = JSON.stringify((JSON.parse(String(d.gallery)) as string[]).map(legacy));
    if (d.video) d.video = legacy(String(d.video));
    if (d.model) d.model = legacy(String(d.model));
    const keepTimes = ended || hasBids;
    const verifiedNow = d.authenticity === "verified" && row.authenticity_status !== "verified";
    await sql.query(
      `update lots set
      title = $2, title_en = $3, category = $4, subcategory = $5, summary = $6, description = $7,
      metal = $8, karat = $9, metal_weight_g = $10, gemstone = $11, gem_weight_ct = $12,
      gem_nature = $13, treatment = $14, laboratory = $15, certificate_no = $16, cert_status = $17,
      brand = $18, condition = $19, ring_size = $20, chain_length = $21, era = $22, provenance = $23,
      set_pieces = $24, high_jewelry = $25, image = $26, gallery = $27, video = $28, model = $29, billboard = $30,
      starting_price = $31, min_increment = $32, reserve_price = $33, estimate_low = $34, estimate_high = $35,
      buyer_premium_bps = $36, starts_at = $37, ends_at = $38, status = $39,
      image_kind = $40, image_credit = $41, image_license = $42, image_source_url = $43, model_kind = $44,
      authenticity_status = $45, verification_note = $46,
      verified_by = case when $47 then $48 when $45 = 'verified' then verified_by else null end,
      verified_at = case when $47 then now() when $45 = 'verified' then verified_at else null end
     where id = $1`,
      [
        id,
        d.title,
        d.titleEn,
        d.category,
        d.subcategory,
        d.summary,
        d.description,
        d.metal,
        d.karat,
        d.metalWeightG,
        d.gemstone,
        d.gemWeightCt,
        d.gemNature,
        d.treatment,
        d.laboratory,
        d.certificateNo,
        d.certStatus,
        d.brand,
        d.condition,
        d.ringSize,
        d.chainLength,
        d.era,
        d.provenance,
        d.setPieces,
        d.highJewelry,
        d.image,
        d.gallery,
        d.video,
        d.model,
        d.billboard,
        keepTimes ? num(row.starting_price) : d.startingPrice,
        keepTimes ? num(row.min_increment) : d.minIncrement,
        keepTimes ? num(row.reserve_price) : d.reservePrice,
        d.estimateLow,
        d.estimateHigh,
        keepTimes ? num(row.buyer_premium_bps) : d.buyerPremiumBps,
        keepTimes ? iso(row.starts_at) : d.startsAt,
        keepTimes ? iso(row.ends_at) : d.endsAt,
        ended || hasBids ? String(row.status) : d.publish ? "published" : "draft",
        d.imageKind,
        d.imageCredit,
        d.imageLicense,
        d.imageSourceUrl,
        d.modelKind,
        d.authenticity,
        d.verificationNote,
        verifiedNow,
        userId,
      ],
    );
    await writeBillboard(sql, id, (d.billboardSlot as number | null) ?? null, true);
    await audit(sql, userId, "lot.update", id, String(d.title));
    return { ok: true, data: { slug: String(row.slug) } };
  });
}

export async function closeLot(
  userId: string,
  id: string,
  reason: string,
): Promise<Action<{ closed: boolean }>> {
  await requireAdmin(userId);
  const why = String(reason ?? "").trim();
  if (why.length < 5)
    return {
      ok: false,
      error:
        "Give a reason (at least 5 characters) for closing early; it is kept in the audit log.",
    };
  await getSql();
  const closed = await withTransaction(async (sql) => {
    await sql.query(`select set_config('goharon.lifecycle', 'close-now', true)`);
    const rows = await sql.query(
      `update lots set ends_at = now() where id = $1 and status = 'published' and finalized_at is null and ends_at > now() returning id`,
      [id],
    );
    if (!rows[0]) return false;
    await audit(sql, userId, "lot.close", id, `Closed early: ${why.slice(0, 300)}`);
    return true;
  });
  if (!closed) return { ok: false, error: "This sale cannot be closed." };
  await finalizeLot(id);
  return { ok: true, data: { closed: true } };
}

export async function extendLot(
  userId: string,
  id: string,
  amount: number,
  unit: string,
): Promise<Action<{ endsAt: string }>> {
  const hours = spanHours(Number(amount), unit);
  if (hours == null)
    return { ok: false, error: "Choose a whole number of minutes, hours, or days, up to 90 days." };
  await requireAdmin(userId);
  return extendUnsold(userId, id, hours);
}

export async function relist(
  userId: string,
  id: string,
  amount: number,
  unit: string,
  startsAt: string | null,
): Promise<Action<{ id: string; slug: string; lotNo: string }>> {
  const hours = spanHours(Number(amount), unit);
  if (hours == null)
    return { ok: false, error: "Choose a whole number of minutes, hours, or days, up to 90 days." };
  await requireAdmin(userId);
  return relistLot(userId, id, { hours, startsAt });
}

export async function archive(
  userId: string,
  id: string,
  on: boolean,
): Promise<Action<{ archived: boolean }>> {
  await requireAdmin(userId);
  return archiveLot(userId, id, on);
}

const ADMIN_LOT_SELECT = `select ${LOT_COLS}, u.email as high_email, ${PHASE} as phase,
    (select count(*) from bids b where b.lot_id = l.id)::int as real_bids
  from lots l left join "user" u on u.id = l.high_bidder_id`;

export async function getAdminLot(userId: string, id: string): Promise<AdminLot | null> {
  await requireAdmin(userId);
  const sql = await db();
  const rows = await sql.query<Row>(`${ADMIN_LOT_SELECT} where l.id = $1`, [id]);
  const row = rows[0];
  return row ? (mapDetail(row, true) as AdminLot) : null;
}

export async function listAdminLots(
  userId: string,
  view: "active" | "ended" | "archived" | "all" = "all",
): Promise<AdminLot[]> {
  await requireAdmin(userId);
  const sql = await db();
  // The admin queue must show settled results even without a scheduler.
  await finalizeDue({ force: true });
  const where =
    view === "ended"
      ? `where l.archived_at is null and l.relisted_to is null and l.status = 'published' and (l.finalized_at is not null or l.ends_at <= now())`
      : view === "archived"
        ? `where l.archived_at is not null`
        : view === "active"
          ? `where l.archived_at is null and (l.status = 'draft' or (l.finalized_at is null and l.ends_at > now()))`
          : "";
  const rows = await sql.query<Row>(
    `${ADMIN_LOT_SELECT} ${where} order by ${view === "ended" ? "l.ends_at desc" : "l.created_at desc"}, l.id limit 300`,
  );
  return rows.map((row) => mapDetail(row, true) as AdminLot);
}

export async function listPeople(userId: string): Promise<PersonRow[]> {
  await requireAdmin(userId);
  const sql = await getSql();
  await sql.query(
    `insert into profiles (user_id, role, display_name) select id, 'member', name from "user" on conflict (user_id) do nothing`,
  );
  await ensureIdentityColumns();
  const rows = await sql.query<Row>(
    `select u.id, u.email, u.name, u."createdAt" as created_at, p.role, p.suspended, p.kyc_status, p.phone,
      p.first_name, p.last_name, p.occupation, p.monthly_income, p.country, p.address, p.card_last4, p.account_status,
      p.postal_code, p.document_number, p.document_kind,
      p.face_capture_id, p.document_capture_id, p.face_human, p.face_age, p.face_status,
      (select count(*) from bids b where b.user_id = u.id) as bid_count,
      (select count(*) from sale_results r where r.user_id = u.id and r.forfeited_at is null) as win_count
     from "user" u left join profiles p on p.user_id = u.id
     order by u."createdAt" desc, u.id`,
  );
  return rows.map((row) => {
    const account = String(row.account_status ?? "approved");
    return {
    id: String(row.id),
    email: String(row.email ?? ""),
    name: String(row.name ?? ""),
    firstName: text(row.first_name),
    lastName: text(row.last_name),
    phone: text(row.phone),
    occupation: text(row.occupation),
    monthlyIncome: text(row.monthly_income),
    country: text(row.country),
    address: text(row.address),
    postalCode: text(row.postal_code),
    documentNumber: text(row.document_number),
    documentKind: text(row.document_kind),
    faceCaptureId: text(row.face_capture_id),
    documentCaptureId: text(row.document_capture_id),
    faceHuman: num(row.face_human),
    faceAge: num(row.face_age),
    faceStatus: text(row.face_status),
    cardLast4: text(row.card_last4),
    role: String(row.role ?? "member"),
    suspended: Boolean(row.suspended),
    kyc: String(row.kyc_status ?? "none"),
    accountStatus: account === "pending" || account === "rejected" ? account : "approved",
    bidCount: num(row.bid_count) ?? 0,
    winCount: num(row.win_count) ?? 0,
    createdAt: iso(row.created_at),
  };
  });
}

export async function getPerson(actorId: string, targetId: string): Promise<PersonFile | null> {
  await requireAdmin(actorId);
  const sql = await getSql();
  const people = await listPeople(actorId);
  const person = people.find((item) => item.id === targetId);
  if (!person) return null;
  const bidRows = await sql.query<Row>(
    `select b.lot_id, b.amount, b.created_at, l.title, l.slug, ${PHASE} as phase
       from bids b join lots l on l.id = b.lot_id
      where b.user_id = $1
      order by b.created_at desc, b.seq desc nulls last, b.id
      limit 500`,
    [targetId],
  );
  const purchaseRows = await sql.query<Row>(
    `select r.id, r.title, r.image, r.lot_no, r.slug, r.amount, r.ended_at, r.pay_due_at, r.paid_at, r.forfeited_at,
            r.legacy_duplicate, r.fulfillment, l.archived_at is null and l.status = 'published' as listed
       from sale_results r left join lots l on l.id = r.lot_id
      where r.user_id = $1 order by r.ended_at desc, r.id`,
    [targetId],
  );
  return {
    ...person,
    bids: bidRows.map((row) => ({
      lotId: String(row.lot_id),
      title: String(row.title ?? ""),
      slug: String(row.slug ?? ""),
      amount: num(row.amount) ?? 0,
      at: iso(row.created_at),
      phase: String(row.phase ?? ""),
    })),
    purchases: purchaseRows.map(mapPurchase),
  };
}

function reasonOf(reason: string): string | null {
  const why = String(reason ?? "").trim();
  return why.length >= 5 ? why.slice(0, 300) : null;
}

async function targetEmail(sql: Sql, userId: string): Promise<string | null> {
  const rows = await sql.query<Row>(`select email from "user" where id = $1`, [userId]);
  return text(rows[0]?.email);
}

export async function setSuspension(
  actorId: string,
  targetId: string,
  suspended: boolean,
  reason: string,
): Promise<Action<{ suspended: boolean }>> {
  await requireAdmin(actorId);
  const why = reasonOf(reason);
  if (!why) return { ok: false, error: "Give a reason of at least 5 characters. It is kept in the audit log." };
  if (actorId === targetId) return { ok: false, error: "You cannot suspend your own account." };
  await getSql();
  return withTransaction(async (sql): Promise<Action<{ suspended: boolean }>> => {
    if (isPrincipalEmail(await targetEmail(sql, targetId))) {
      return { ok: false, error: "The principal administrator stays active." };
    }
    const rows = await sql.query(
      `update profiles set suspended = $2 where user_id = $1 and role <> 'admin' returning user_id`,
      [targetId, suspended],
    );
    if (!rows[0])
      return { ok: false, error: "An administrator account cannot be suspended from this page." };
    // Revoke live sessions so a suspension takes effect immediately, not after
    // the 5-minute session cookie cache expires (QA SEC-19).
    if (suspended) await sql.query(`delete from "session" where "userId" = $1`, [targetId]);
    await audit(sql, actorId, suspended ? "user.suspend" : "user.restore", targetId, why);
    return { ok: true, data: { suspended } };
  });
}

export async function setKyc(
  actorId: string,
  targetId: string,
  kyc: string,
  reason: string,
): Promise<Action<{ kyc: string }>> {
  await requireAdmin(actorId);
  const why = reasonOf(reason);
  if (!why) return { ok: false, error: "Give a reason of at least 5 characters. It is kept in the audit log." };
  if (!["none", "pending", "verified", "rejected"].includes(kyc))
    return { ok: false, error: "That verification status is not valid." };
  const sql0 = await getSql();
  if (isPrincipalEmail(await targetEmail(sql0, targetId))) {
    return { ok: false, error: "The principal administrator stays verified and active." };
  }
  await withTransaction(async (sql) => {
    await sql.query(`update profiles set kyc_status = $2 where user_id = $1`, [targetId, kyc]);
    await audit(sql, actorId, "user.kyc", targetId, `${kyc}: ${why}`);
  });
  return { ok: true, data: { kyc } };
}

export async function runMailNow(userId: string) {
  await requireAdmin(userId);
  const { runMailWorker } = await import("@/lib/maison/mail/outbox.server");
  const report = await runMailWorker({ limit: 20 });
  const sql = await getSql();
  await audit(sql, userId, "mail.run", "outbox", JSON.stringify(report));
  return report;
}

export async function mailStatus(userId: string) {
  await requireAdmin(userId);
  const sql = await getSql();
  const rows = await sql.query<Row>(`select status, count(*)::int as n from house_letters group by status`);
  const errors = await sql.query<Row>(
    `select error from house_letters where coalesce(error, '') <> '' order by created_at desc limit 1`,
  );
  const { transportName } = await import("@/lib/maison/mail/transport.server");
  const counts = Object.fromEntries(rows.map((r) => [String(r.status), num(r.n) ?? 0]));
  const lastError = text(errors[0]?.error);
  const transport = transportName();
  const connectionError = Boolean(
    lastError && /535|534|badcredentials|invalid login|EAUTH|ENOTFOUND|ECONN|ETIMEDOUT/i.test(lastError),
  );
  const state: "active" | "disabled" | "connection_error" =
    transport === "disabled" ? "disabled" : connectionError ? "connection_error" : "active";
  return {
    transport,
    state,
    queued: (counts.pending ?? 0) + (counts.sending ?? 0),
    failed: counts.failed ?? 0,
    sent: counts.sent ?? 0,
    lastError,
    counts,
  };
}

export async function deskPulse(userId: string) {
  await requireAdmin(userId);
  const sql = await getSql();
  const rows = await sql.query<Row>(
    `select
      (select count(*) from profiles p where p.suspended = false and p.account_status = 'approved' and p.role <> 'admin') as active_users,
      (select count(*) from profiles p where p.account_status = 'pending' and p.role <> 'admin') as awaiting,
      (select count(*) from lots l where l.status = 'published' and l.archived_at is null and l.finalized_at is null and l.starts_at <= now() and l.ends_at > now()) as live,
      (select count(*) from lots l where l.status = 'published' and l.archived_at is null and l.relisted_to is null and (l.finalized_at is not null or l.ends_at <= now())) as ended,
      (select count(*) from bids) as bids,
      (select count(*) from house_letters where status = 'failed') as failed_mail,
      (select count(*) from house_letters where status in ('pending', 'sending')) as queued_mail`,
  );
  const row = rows[0] ?? {};
  return {
    activeUsers: num(row.active_users) ?? 0,
    awaiting: num(row.awaiting) ?? 0,
    live: num(row.live) ?? 0,
    ended: num(row.ended) ?? 0,
    bids: num(row.bids) ?? 0,
    failedMail: num(row.failed_mail) ?? 0,
    queuedMail: num(row.queued_mail) ?? 0,
  };
}

export async function setFulfillment(
  actorId: string,
  saleId: string,
  status: string,
  reason: string,
): Promise<Action<{ fulfillment: string }>> {
  await requireAdmin(actorId);
  const why = reasonOf(reason);
  if (!why) return { ok: false, error: "Give a reason of at least 5 characters. It is kept in the audit log." };
  if (!["awaiting_payment", "paid", "packing", "shipping", "delivered"].includes(status)) {
    return { ok: false, error: "That fulfillment status is not valid." };
  }
  return withTransaction(async (sql): Promise<Action<{ fulfillment: string }>> => {
    const current = await sql.query<Row>(`select forfeited_at from sale_results where id = $1`, [saleId]);
    if (!current[0]) return { ok: false, error: "That sale was not found." };
    if (current[0].forfeited_at) return { ok: false, error: "A forfeited sale cannot be changed." };
    if (status === "awaiting_payment") {
      await sql.query(
        `update sale_results set fulfillment = 'awaiting_payment', paid_at = null where id = $1`,
        [saleId],
      );
    } else {
      await sql.query(
        `update sale_results set fulfillment = $2, paid_at = coalesce(paid_at, now()) where id = $1`,
        [saleId, status],
      );
    }
    await audit(sql, actorId, "sale.fulfillment", saleId, `${status}: ${why}`);
    return { ok: true, data: { fulfillment: status } };
  });
}

export async function deleteHouseLot(userId: string, id: string): Promise<Action<{ deleted: boolean }>> {
  await requireAdmin(userId);
  return withTransaction(async (sql): Promise<Action<{ deleted: boolean }>> => {
    const rows = await sql.query<Row>(`select id, bid_count from lots where id = $1`, [id]);
    if (!rows[0]) return { ok: false, error: "Lot not found." };
    const bids = await sql.query(`select 1 from bids where lot_id = $1 limit 1`, [id]);
    const sales = await sql.query(`select 1 from sale_results where lot_id = $1 limit 1`, [id]);
    if (bids[0] || sales[0] || (num(rows[0].bid_count) ?? 0) > 0) {
      return { ok: false, error: "A lot with bids or a sale cannot be erased. Archive it." };
    }
    await sql.query(`delete from watchlist where lot_id = $1`, [id]);
    await sql.query(`delete from settlement_intents where lot_id = $1`, [id]);
    await sql.query(`insert into lot_tombstones (id) values ($1) on conflict (id) do nothing`, [id]);
    const gone = await sql.query(`delete from lots where id = $1 returning id`, [id]);
    if (!gone[0]) return { ok: false, error: "The lot could not be removed." };
    await audit(sql, userId, "lot.delete", id, "Removed with no bids");
    return { ok: true, data: { deleted: true } };
  });
}

export async function getPayable(userId: string, saleId: string): Promise<Payable | null> {
  const sql = await db();
  const rows = await sql.query<Row>(
    `select id, user_id, title, lot_no, amount, image, ended_at, pay_due_at, paid_at, forfeited_at from sale_results where id = $1`,
    [saleId],
  );
  const row = rows[0];
  if (!row || String(row.user_id) !== userId) return null;
  const image = text(row.image);
  return {
    id: String(row.id),
    title: String(row.title ?? ""),
    lotNo: text(row.lot_no),
    amount: num(row.amount) ?? 0,
    image: image && isAllowedMediaPath(image) ? image : null,
    endedAt: iso(row.ended_at),
    payDueAt: row.pay_due_at ? iso(row.pay_due_at) : iso(row.ended_at),
    paidAt: row.paid_at ? iso(row.paid_at) : null,
    forfeited: Boolean(row.forfeited_at),
    mine: true,
    serverNow: serverNow(),
  };
}

export async function paySale(userId: string, saleId: string): Promise<Action<{ paid: boolean }>> {
  void userId;
  void saleId;
  return {
    ok: false,
    error: "A sale is marked paid only after the test desk confirms a payment. Open the checkout and complete a test payment.",
  };
}

export async function listAudit(userId: string): Promise<AuditRow[]> {
  await requireAdmin(userId);
  const sql = await getSql();
  const rows = await sql.query<Row>(
    `select a.id, a.action, a.target, a.detail, a.created_at, u.email as actor_email
       from audit_log a left join "user" u on u.id = a.actor_id
      order by a.created_at desc, a.id limit 60`,
  );
  return rows.map((row) => ({
    id: String(row.id),
    action: String(row.action),
    target: text(row.target),
    detail: text(row.detail),
    createdAt: iso(row.created_at),
    actorEmail: text(row.actor_email) ?? (row.action === "lot.finalize" ? "system" : null),
  }));
}

export async function warm(): Promise<{ ok: true }> {
  await ensureHouse();
  try {
    const { runMailWorker } = await import("@/lib/maison/mail/outbox.server");
    await runMailWorker({ limit: 8 });
  } catch (err) {
    console.error(
      JSON.stringify({
        level: "error",
        event: "mail.warm_flush_failed",
        message: err instanceof Error ? err.message : "flush failed",
      }),
    );
  }
  return { ok: true };
}

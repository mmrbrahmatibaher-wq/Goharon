# QA Nov 7 — disposition of all 91 findings (FULL-DEFECTS-fa.md)

Each ID has exactly one disposition: **Fixed**, **Deferred** or **N/A**. "Fixed" means the evidence column was run on this local copy.

Abbreviations:

| Abbreviation | Meaning |
|---|---|
| L | `tests/integration/lifecycle.test.ts` |
| S | `tests/integration/security.test.ts` |
| O | `tests/integration/ops.test.ts` |
| A | `tests/integration/auth-mail.test.ts` |
| U | `tests/unit/pure.test.ts` |
| F | `tests/unit/fail-closed.test.ts` |
| E | `tests/e2e/smoke.mjs` (results in `evidence/final/e2e/`) |
| EV | `evidence/final/` |

Integration suites (L, S, O, A) run against real PostgreSQL 17 (`TEST_DATABASE_URL=… npx vitest run`, a disposable database that is recreated; log in `evidence/final/vitest-postgres.log`). Without it they skip, and `npm test` runs the unit and platform suites.

Totals:
- **Fixed: 77**
- **Deferred: 13**
- **N/A: 1**

## Auction (AUC)
| ID | Sev | Disposition | Evidence / note |
|---|---|---|---|
| AUC-01 | Critical | Fixed | L "C3/AUC-01: an ended, sold lot cannot be edited back open; one sale per lot; one winner letter". DB trigger `lots_guard` plus the unique index `sale_results_one_per_lot`. |
| AUC-02 | Critical | Fixed | L "C3/AUC-02: extend never deletes bids…" and "extend works only for an unsold lot that never had a bid". Relist creates a new id linked by `relisted_from`/`relisted_to`. |
| AUC-03 | High | Fixed | L "C3/AUC-03: archive is soft…". E "admin: no Delete action exists". The `bids_append_only` trigger blocks deletes. |
| AUC-04 | Med | Fixed | L "AUC-04/AUC-05/AUC-08/DB-05: windows and money are validated…". |
| AUC-05 | Med | Fixed | Same test. One shared `MAX_CENTS` cap for start price and bids. |
| AUC-06 | Med | Fixed | L "concurrency/AUC-06: 20 simultaneous ladder bids → sequence order equals amount order". Uses `bid_seq` and `clock_timestamp()`. |
| AUC-07 | Med | Fixed | L "AUC-07: anti-snipe extends a bounded number of times". |
| AUC-08 | Low | Fixed | U "parses dollars strictly". L AUC-04/05/08 test. "1e3" and amounts with three decimals are rejected. |
| AUC-09 | Low | Fixed | L "AUC-09: the current leader cannot raise against themselves". |
| AUC-10 | Med | Fixed | L "AUC-10: a retried bid with the same idempotency key returns the original success". Unique index `bids_user_idem_idx`. |
| AUC-11 | Med | Fixed | L "AUC-11: payloads carry the server clock". U "uses the supplied server time". E "clock skew +1 day: live lot still shows time remaining". |
| AUC-12 | Low | Fixed | L "AUC-12: public history uses stable per-lot pseudonyms and pages". |
| AUC-13 | Med | Fixed | L "AUC-13: with a scheduler configured, public reads do not write". O "MAIL-02 … scheduler". |
| AUC-14 | Med | Fixed | L "AUC-14: buyer's premium and close time are locked after the first bid". |
| AUC-15 | Low | **N/A** | Proxy or max bidding is not part of this product. Per the owner's rule it was not added. |
| AUC-16 | Low | Fixed | Same L AUC-14 test ("close needs a reason"). The admin UI asks for confirmation and a reason. |

## Database (DB)
| ID | Sev | Disposition | Evidence / note |
|---|---|---|---|
| DB-01 | High | Fixed | L "DB-01: CHECK constraints reject invalid rows written directly". All 13 NOT VALID constraints validated on the legacy copy: EV `legacy-constraints.txt`. |
| DB-02 | Med | Fixed | O "DB-02: a user with bids cannot be hard-deleted". FKs in 0005/0007, validated on the legacy copy. |
| DB-03 | High | Fixed | O "DB-03: … rolls everything back" and "DB-03: if the audit write fails, updateLot's lot change is rolled back too (fault injection)". `withTransaction` wraps create, update and close lot, contact, pay, suspend, KYC and the outbox. |
| DB-04 | Med | Fixed | `ensureSchema` was removed. Schema changes happen only in `migrations/`. A grep shows no runtime DDL apart from the `_migrations` ledger. See docs/MIGRATIONS.md. |
| DB-05 | Med | Fixed | 0005 changes money columns to `bigint`. L AUC-04/05/08/DB-05 test, with a clean error over the cap. |
| DB-06 | Med | **Deferred** | Partly done. New uploads go to `media_assets` and are served at `/media/<id>`. Lists no longer use `select l.*`. Unsafe legacy data URLs are quarantined. **Owner dependency:** object storage (S3/R2/Vercel Blob) and moving old data URLs out of the rows. |
| DB-07 | High | **Deferred** | Owner access to Neon is needed. A runbook with RPO/RTO and a restore drill is in docs/BACKUP-RESTORE.md. The local restore of `legacy.sql` was done. |
| DB-08 | Med | Fixed | F "DB-08: production without DATABASE_URL refuses the in-memory database". |
| DB-09 | Low | Fixed | Indexes in 0005/0007. EV `db09-explain.txt` shows index scans. |
| DB-10 | Med | Fixed | Partial unique index on one active sale per lot. Legacy duplicates are flagged, not deleted (EV `legacy-constraints.txt`). The "20 simultaneous finalizers" test in L yields one sale. |
| DB-11 | Low | **Deferred** | The copy in `migrations/auth/` is part of the platform template and is used by `check:auth`. Merging it would change the auth setup, which is frozen. |

## Security (SEC)
| ID | Sev | Disposition | Evidence / note |
|---|---|---|---|
| SEC-01 | Critical | Fixed (code) | No password in source or bundle. The admin comes only from bootstrap env (S "C1/SEC-14"). **Owner step:** rotate the production password and delete old archives (docs/REMEDIATION.md §1). |
| SEC-02 | Critical | Fixed (code + copy) | S "C2/SEC-02: card numbers are neither accepted nor returned". Guarded purge run on the copy: EV `pan-purge-copy.txt`. **Production:** docs/REMEDIATION.md §2. Nothing destructive was run on production. |
| SEC-03 | High | Fixed | U "only allows same-origin paths". E "open redirect /\\evil.example stays on this origin". |
| SEC-04 | High | Fixed | S "MAIL-01/SEC-04/H1 … links use the canonical origin". EV `signin-mail-live.txt` (a forged X-Forwarded-Host is ignored). |
| SEC-05 | High | Fixed | The anonymous flush endpoint was removed. `/api/cron/*` needs `CRON_SECRET`: EV `http-checks.txt` shows 401. |
| SEC-06 | High | **Deferred** | Done: DB-backed rate limits on sign-up, sign-in and password routes (EV `sec12-ratelimit.txt`), and the welcome letter was removed. Not done: required email verification would lock out existing unverified users and needs a working mail provider, and CAPTCHA (Turnstile) needs owner keys. Both are owner decisions. Remaining risk: the sign-in notice after sign-up goes to the address that was typed, at most 5 per IP per hour. |
| SEC-07 | Med | Fixed | U "sets CSP, frame, sniffing and referrer policies". EV `http-checks.txt`. Limitation: `script-src` still needs `'unsafe-inline'` for the SSR hydration script, with no nonce. |
| SEC-08 | Med | Fixed | E "session token not kept in sessionStorage". HttpOnly cookie only. |
| SEC-09 | Med | Fixed | U "accepts a real PNG…" and "rejects HTML, executables…". S "SEC-09/SEC-17". E upload tests (nosniff, sandbox CSP, HTML-as-PNG gives 415). |
| SEC-10 | Med | Fixed | zod validators on every serverFn (`api.ts`). EV `sec10-validation.txt` shows the generic "Invalid request." with no internal details. |
| SEC-11 | Med | **Deferred** | Better Auth 1.6.x has advisories fixed in 1.7.7. The critical and high advisories affect Magic Link, OAuth state and OAuth Proxy plugins, which are not enabled here (only genericOAuth and bearer). The low rate-limit race does apply. Upgrading needs an owner test window because the auth setup is frozen. EV `npm-audit.log`. |
| SEC-12 | Med | Fixed | EV `sec12-ratelimit.txt` (10×401 then 429). Bids are protected by atomic, idempotent checks and the leader rule. |
| SEC-13 | Low | **Deferred** | Better Auth returns "User already exists" (EV `sec12-ratelimit.txt`). This becomes fixable together with email verification (SEC-06). Rate limiting reduces bulk enumeration. |
| SEC-14 | Med | Fixed | S "C1/SEC-14: no admin without explicit bootstrap env; a sign-up with the admin email stays a member". |
| SEC-15 | Med | Fixed | S "SEC-15: income is optional for bidding". |
| SEC-16 | Low | Fixed | model-viewer is self-hosted. E "FE-08/SEC-16: viewer is self-hosted (no third-party requests)". |
| SEC-17 | Low | Fixed | S "SEC-09/SEC-17: lot media must be same-origin uploads". The CSP `img-src` allows only self. |
| SEC-18 | Low | **Deferred** | The preview OAuth client constant belongs to the platform template (frozen auth integration). It is a public client id for preview, not a production secret. |
| SEC-19 | Low | Fixed | S "SEC-19: suspending a member revokes their sessions immediately". |
| SEC-20 | Med | Fixed | F "SEC-20: production with a database but no BETTER_AUTH_SECRET refuses to start auth". |

## Mail (MAIL)
| ID | Sev | Disposition | Evidence / note |
|---|---|---|---|
| MAIL-01 | High | Fixed | S "MAIL-01/SEC-04/H1: 20 concurrent workers send each letter exactly once". SKIP LOCKED with a lease, and an Idempotency-Key. |
| MAIL-02 | High | Fixed | O "MAIL-02: with no page views at all, the scheduler finalizes and delivers the winner letter". Cron routes plus `SCHEDULER_INTERVAL_MS`. |
| MAIL-03 | Med | Fixed | S "MAIL-03: with no provider configured nothing is sent and nothing falls back to a personal mailbox". The default transport is `disabled`. |
| MAIL-04 | Med | **Deferred** | The code refuses Resend without `MAIL_FROM`, so the default `onboarding@resend.dev` sender is gone. **Owner:** verify a domain and set up SPF, DKIM and DMARC (docs/MAIL.md). |
| MAIL-05 | Med | Fixed | S "MAIL-05: transient failures back off and give up after the attempt cap". |
| MAIL-06 | Low | Fixed (superseded) | The first-visit welcome letter was removed, so existing users get nothing at deploy. It was replaced by one sign-in notice per new session, covered by the real Better Auth flow in A, by S "MAIL-06…" and by EV `signin-mail-live.txt`. |
| MAIL-07 | Low | Fixed | Responsive table layout with a preheader and a plain-text part. EV `email-previews/` shows no overflow at 320 or 640 px. A postal address and preferences link are intentionally absent: these are transactional letters, and no address was supplied, so none was invented. |
| MAIL-08 | Low | Fixed | Admin wording comes from the Canva copy and does not mention deleting. S "MAIL-06: the administrator gets admin wording". |
| MAIL-09 | Low | Fixed | The body is built once, with the canonical origin, when the letter is queued. The worker does no string replacement (`outbox.server.ts`). |

## Performance (PERF)
| ID | Sev | Disposition | Evidence / note |
|---|---|---|---|
| PERF-01 | High | Fixed | L "PERF-01: the polling payload stays tiny". E "polling responses are small (<2 KB each)". |
| PERF-02 | High | Fixed | L "AUC-13 … public reads do not write". EV `load-dev.txt`: 200 concurrent getLotLive requests, p95 207 ms. |
| PERF-03 | Med | Fixed | U "rejects oversized server-function bodies". EV `http-checks.txt` (2 MB gives 413). |
| PERF-04 | Med | **Deferred** | SSE or WebSocket push would need a long-lived connection, which the Vercel serverless setup does not support without new infrastructure. Polling is now a light endpoint every 3 seconds and stops in hidden tabs. |
| PERF-05 | Low | Fixed | getHome runs no maintenance writes. One pooled client is used. EV `load-dev.txt`. |

## Operations (OPS)
| ID | Sev | Disposition | Evidence / note |
|---|---|---|---|
| OPS-01 | Med | Fixed | Structured JSON logs with request ids for bids and the scheduler. EV `ops01-bid-log-sample.txt`. An error tracker (Sentry) is optional and up to the owner. |
| OPS-02 | Low | Fixed | The delivery ZIP contains source, docs and evidence only. There is no node_modules, `.vercel`, `.output`, old projects or env files. Checked when the zip was built (see the zip listing in the report). |
| OPS-03 | Low | Fixed | `public/robots.txt` is served with 200 (EV `http-checks.txt`). No sitemap: lot URLs change often, so the owner should decide. |
| OPS-04 | Low | Fixed | `npm test` is green, and `check:auth` exits 0 (EV `npm-test.log`, `check-auth.log`). The 13 platform template tests were moved to `npm run test:template` and are disclosed in the README. |
| OPS-05 | Med | **Deferred** | Production env is visible only to the owner. A checklist is in docs/REMEDIATION.md §5. The fail-closed checks (DB-08, SEC-20) stop a misconfigured deploy. |

## Frontend (FE)
| ID | Sev | Disposition | Evidence / note |
|---|---|---|---|
| FE-01 | Med | Fixed | E "lot: no hydration error" and the home hydration checks (desktop and mobile). |
| FE-02 | Med | Fixed | axe in E on home, /auctions, /jewelry, /login, /guide and the admin desk shows no serious or critical findings. Added labels and the `gold-ink` contrast token. |
| FE-03 | Low | Fixed | E "bid input has min/step". Amounts shown with currency and separators. |
| FE-04 | Low | Fixed | E "FE-04: losing the connection shows a stale-data notice" and "notice clears after reconnecting". |
| FE-05 | Low | Fixed | U "names the real reason a lot is unsold". |
| FE-06 | Low | Fixed | No card field anywhere: E "register form has no card field", S C2/SEC-02. |
| FE-07 | Low | Fixed | ESLint 0 problems (EV `eslint.log`). |
| FE-08 | Low | Fixed | E: 3D labelled, opt-in, self-hosted; falls back without WebGL. One demo lot has an illustrative model. Also fixed a real React crash (`removeChild`) in `jewel-stage.tsx`. |
| FE-09 | Low | Fixed | One shared limit constant for client and server (`media` limits). U media tests. |
| FE-10 | Low | Fixed | E "FE-10: past view explains why it is empty". |
| FE-11 | Low | Fixed | 0007 resets an unchosen "christmas" theme to classic. The theme is no longer forced at runtime. |

## Content (CNT)
| ID | Sev | Disposition | Evidence / note |
|---|---|---|---|
| CNT-01 | High | Fixed | Each image is labelled by kind. E "lot: non-photo image is labelled". EV `cnt-provenance-kinds.txt`. |
| CNT-02 | High | Fixed | S "CNT-02: 'verified' needs a recorded verification note". E "authenticity status is stated". Provenance is hidden while unverified. |
| CNT-03 | Med | Fixed | The admin form has empty spec defaults (no prefilled weight, carat or treatment). Demo specs are labelled as unverified demo listings. |
| CNT-04 | Med | Fixed | `public/brands/` was deleted. No brand logos are used. |
| CNT-05 | Med | Fixed | Images without a source are labelled `unknown_source` (6 in the demo DB). `media_assets` stores credit, licence and source. **Owner:** supply real photos (docs/MEDIA-PROVENANCE.md). |

## Code quality (CQ)
| ID | Sev | Disposition | Evidence / note |
|---|---|---|---|
| CQ-01 | Med | **Deferred** | Partly done: lifecycle, media, mail, scheduler, provenance and the sign-in mail are now separate modules. `queries.server.ts` is still large. Splitting it further is a no-behaviour-change refactor that was postponed to limit risk. |
| CQ-02 | High | Fixed | Domain test suites L, S, O, A, U and F, plus E (EV `npm-test.log`, `vitest-postgres.log`, `e2e/`). |
| CQ-03 | Low | Fixed | ESLint 0 problems (EV `eslint.log`). |
| CQ-04 | Low | **Deferred** | The remaining unused files (p2p, popup) belong to the platform template and the frozen auth integration. Removing them risks the preview login. |
| CQ-05 | Low | Fixed | One `esc`, and money formatting only through `usd()`. |
| CQ-06 | Low | Fixed | Validation now goes through zod. A grep found no dead branch left. |
| CQ-07 | Low | Fixed | `requireAdmin` has no unused parameter and does not upsert on every call. |
| CQ-08 | Low | **Deferred** | `house_letters.sale_id` now holds the dedupe key, as documented in docs/MAIL.md. Renaming the column would be a breaking migration. |
| CQ-09 | Low | Fixed | zod-typed API boundary (`api.ts`). Shared SQL fragments in queries. |

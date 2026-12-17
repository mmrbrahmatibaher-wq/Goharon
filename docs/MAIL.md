# Email

## Letters (exactly two)

| Letter | Trigger | Dedupe key (`house_letters.sale_id`) | Button |
|---|---|---|---|
| Sign-in notice, with member or administrator wording | The Better Auth `session.create` hook fires for every **new** session: sign-in, the automatic sign-in after sign-up, and social sign-in. | `signin-<sessionId>` | Member: `{origin}/account`. Admin: `{origin}/admin`. |
| Auction won | Written in the same transaction as the unique, finalized `sale_results` row. | `win-<lotId>`. The unique key allows one winner letter per lot, ever. | `{origin}/account` (results). The email contains **no payment link**. |

Never sent:
- on a session refresh or token refresh (these update the session row and do not create one);
- on any GET, page view or read;
- from a client.

The old "welcome on first visit" letter and the anonymous flush endpoint have been removed.

Tests:
- `tests/integration/auth-mail.test.ts` (a real Better Auth flow: sign-up → 1, five reads → 1, refresh → 1, sign-in → 2);
- `security.test.ts` (dedupe, wording, canonical links, concurrency);
- `lifecycle.test.ts` (one winner letter, and the unique key rejects a second).

## Outbox worker

`src/lib/maison/mail/outbox.server.ts`:
- **Claims** use `FOR UPDATE SKIP LOCKED` with a 120-second lease.
- **Retries** back off exponentially (1, 2, 4, 8 minutes). After 5 attempts the letter is marked `failed`.
- **Missing configuration** costs no attempts.
- **Idempotency:** the provider receives `Idempotency-Key = goharon-<letter id>`.

The worker runs in one of two ways:
- the `/api/cron/mail` route, authorised with `Authorization: Bearer $CRON_SECRET`;
- `SCHEDULER_INTERVAL_MS`.

## Links and origin

Every link and the logo come from `canonicalOrigin()`, which reads `PUBLIC_ORIGIN`, then `BETTER_AUTH_URL`. Production requires https. `Host` and `X-Forwarded-Host` are never read. A live check sent a forged `X-Forwarded-Host: evil.example`, and the letter did not contain it (`evidence/final/signin-mail-live.txt`).

## Transport and provider configuration (separate from the templates)

| `MAIL_TRANSPORT` | Behaviour |
|---|---|
| unset / `disabled` (**default**) | Nothing is sent. Letters stay queued. |
| `sink` | Writes JSON files to `MAIL_SINK_DIR`. Refused in production. Used locally and in tests. |
| `resend` | Sends through the Resend API. Requires `RESEND_API_KEY` and `MAIL_FROM`. Only the owner should set it. |

No address falls back to a personal mailbox: the old Gmail-connector path has been deleted.

### Turning on real sending (owner)

1. Verify a sending domain with the provider, for example `notices.your-domain`.
2. DNS:
   - **SPF:** include the provider in the TXT record.
   - **DKIM:** add the provider's CNAME or TXT keys.
   - **DMARC:** `_dmarc` TXT `v=DMARC1; p=quarantine; rua=mailto:<a mailbox you own>`. Start with `p=none` if you want a monitoring period.
3. Set `MAIL_FROM="Goharon <notices@your-verified-domain>"`, `RESEND_API_KEY` (as a secret) and `MAIL_TRANSPORT=resend`.
4. Send yourself a test, and check that SPF, DKIM and DMARC pass in the message headers.

A postal address, a company legal name and an unsubscribe link are **not** included. These letters are transactional or security notices, and the owner has not supplied those details. Add them in `templates.ts` (footer) only with real data.

## Design and restyling

- The visual source is the Canva hand-off in [`docs/email-design/`](email-design/):
  - colours and sizes from `design-tokens.json`;
  - copy from `copy/signin.json` and `copy/winner.json`;
  - structure from `html-guidance/`.
- All visual values live in `THEME` in `src/lib/maison/mail/templates.ts` (ivory `#f7f4ee`, ink `#171714`, gold `#b49a62`, which is used only as an accent). Restyle there.
- The body is live text in tables, with a plain-text alternative. The logo is the full `/goharon-logo.png`, 180 px wide, keeping its own aspect ratio (554×138).
- Previews: `node scripts/render-email-previews.mjs <dir> [origin]`. Evidence in `evidence/final/email-previews/`:
  - no horizontal scroll at 320 px or 640 px;
  - no serious or critical axe findings.

Two deliberate wording changes from the hand-off:
- **Admin "review active sessions from the desk":** the desk has no session list, so the text points to Account security, which does exist.
- **Session time:** shown in UTC with the label, because the server does not know the reader's time zone.

The time and device lines are left out when the session does not provide them.

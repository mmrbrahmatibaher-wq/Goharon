# Goharon

Goharon is a jewellery auction house: timed lots, one desk account, a sandbox payment desk, and letters. It is not affiliated with any maker whose photographs are shown as reference.

## Two editions, one repository

| Branch | What the site contains |
|---|---|
| [`main`](https://github.com/mmrbrahmatibaher-wq/Goharon) | This project **with** jewellery, watches, and open auctions |
| [`without-jewelry`](https://github.com/mmrbrahmatibaher-wq/Goharon/tree/without-jewelry) | The same project **with no lots and no auctions** |

The only difference is `WITH_COLLECTION` in [`src/lib/maison/edition.ts`](src/lib/maison/edition.ts). On `main` it is on, and the catalogue is installed. On `without-jewelry` it is off, and the sale room stays empty. Code, appearance, the administrator, and routes are otherwise the same.

```bash
git clone https://github.com/mmrbrahmatibaher-wq/Goharon.git
cd Goharon
git checkout main              # jewellery, watches, and auctions
git checkout without-jewelry   # empty sale room
```

## The only account

Both editions create one account, and that account is the administrator:

| | |
|---|---|
| Email | `goharon.team@gmail.com` |
| Site password | `goharon.team.2026` |
| Role | Administrator (`admin`) |

This is the password for the website, not the Gmail password. If the account already exists, its password is not replaced. Public sign-up can never create an administrator.

The password belongs to this GitHub snapshot. Change it inside the account before a public deployment, and keep `ADMIN_BOOTSTRAP_PASSWORD` only in the host secret store, never in git.

## Run locally

Node 22. Install once.

```bash
npm install
npm run dev
```

The site is at `http://localhost:8080`. Without `DATABASE_URL` the database is in-memory PGLite and disappears when the server stops. For a durable database, copy `.env.example` to `.env.local`, set `DATABASE_URL`, then migrate.

```bash
cp .env.example .env.local
npm run db:migrate
npm run dev
```

## What the desk sees

Sign in with that email, then open `/admin`:

- An overview of visits, the categories people look at most, and how many pieces are on the site
- Revenue charts and a ledger: each month and each year, with amount, date, and time
- Account applications: approved, waiting, and suspended. An account can be activated, suspended, or turned off
- Pieces: add, hide, restore, extend the clock, crop a photograph, and attach a video file or a YouTube link
- Support messages
- Authenticity for each piece, including a laboratory when one was entered

## What a bidder sees

- A cinematic home page, categories, and a lot page with the time remaining
- A bid must be higher than the current bid, and it is kept in the history. An invalid bid is not stored
- A bid in the final minute extends the sale a limited number of times
- When fifty or more people are in one auction, each person waits ten seconds between bids
- When time runs out, the winner is recorded once, in one atomic step
- Forgot password: a six-digit code, valid for fifteen minutes, then a new password
- A sandbox payment desk. The buyer chooses Visa, Mastercard, American Express, PayPal, iDEAL, Apple Pay, or Google Pay. Card numbers are never collected
- A watchlist, and support from the icon at the bottom of the page

Prices and the clock update without reloading the page, and the scroll position stays where it was.

## Mail

Letters leave through an outbox: sign-in, a win, a missed payment window, email confirmation, welcome, account approval, payment, and the password-reset code. Sending is off unless the host configures it. See [`docs/MAIL.md`](docs/MAIL.md). SMTP and Apps Script secrets stay in the server environment. They are not in this repository.

## Production

| Variable | Required | Meaning |
|---|---|---|
| `DATABASE_URL` | yes | PostgreSQL. Production refuses to start without it |
| `BETTER_AUTH_SECRET` | yes | 32 random bytes |
| `PUBLIC_ORIGIN` | yes | The only origin used in email links |
| `CRON_SECRET` | yes | Bearer token for `POST /api/cron/finalize` and `POST /api/cron/mail` |
| `ADMIN_BOOTSTRAP_PASSWORD` | optional | When it is 14 characters or longer, the first start uses it instead of the password in this README |
| `MAIL_TRANSPORT` | to send mail | Unset means nothing is sent |

On Vercel, call both cron routes every minute with `Authorization: Bearer $CRON_SECRET`. On a long-running process, `SCHEDULER_INTERVAL_MS=15000` is enough. Each tick is locked and safe to repeat.

## Tests

```bash
npm test
npm run typecheck
```

The integration suite needs its own database, and the database name must contain `test`:

```bash
TEST_DATABASE_URL=postgres://…/goharon_test npx vitest run
```

## Code map

| Path | Role |
|---|---|
| `src/routes` | Pages: home, auction, account, desk, payment, forgot password |
| `src/lib/maison` | Auction logic, catalogue, mail, sandbox payment |
| `src/lib/maison/edition.ts` | Whether this checkout installs the catalogue |
| `src/lib/maison/catalog30.server.ts` | Jewellery and watches installed on `main` |
| `migrations` | Database schema, in numeric order |
| `public/maison` | Piece photographs |
| `docs` | Mail, migrations, restore |

## Auction rules locked in the database

- A lot has one active sale, and that record is not deleted after it is written
- Bids are append-only
- A finished lot is not reopened. Extend works only for an unsold lot that never received a bid. A relist creates a new lot id
- Simultaneous bids are written in one statement, under the lock on that row

## What is not in git

- `.env`, `.env.local`, and any secret
- The Gmail password, the Apps Script secret, and the reCAPTCHA secret
- Card numbers. The legacy column is dropped by the purge migration
- `node_modules`

Photographs are reference images from the maker’s pages. Goharon is not the maker and is not affiliated with the maker.

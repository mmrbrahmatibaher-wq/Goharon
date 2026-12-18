<p align="center">
  <img src="docs/goharon-banner.png" alt="Goharon — Fine Jewelry Auctions" width="880">
</p>

# Goharon

**Live site:** [https://goharon.grok.me](https://goharon.grok.me)

## The only account

Both editions create one user, and that user is the administrator.

| | |
|---|---|
| Email | `goharon.team@gmail.com` |
| Site password | `goharon.team.2026` |
| Role | Administrator (`admin`) |

Type the password with no space: `team` comes straight after the dot. This is the password for the website, not the Gmail password. If the account already exists, its password is not replaced. Public sign-up can never create an administrator.

## What this site is

Goharon is a jewellery and watch auction house. A piece is offered for a set time, bids are recorded, one winner is named when the clock ends, and the buyer continues at a sandbox payment desk. Sign-in letters, win letters, and the result of an account review are sent from the same house.

Goharon is not the maker of the jewels whose photographs are shown as reference, and it is not affiliated with those houses.

## Two editions, one repository

| Branch | What the site contains |
|---|---|
| [`main`](https://github.com/mmrbrahmatibaher-wq/Goharon) | This project **with** jewellery, watches, piece photographs, and open auctions |
| [`without-jewelry`](https://github.com/mmrbrahmatibaher-wq/Goharon/tree/without-jewelry) | The same project **with no products, no photographs on the sale floor, and no other user**. Only the administrator |

The only difference is `WITH_COLLECTION` in [`src/lib/maison/edition.ts`](src/lib/maison/edition.ts). On `main` it is on, and the catalogue is installed. On `without-jewelry` it is off, and the sale room stays empty. Appearance, routes, the administrator, and the rest of the code are the same.

```bash
git clone https://github.com/mmrbrahmatibaher-wq/Goharon.git
cd Goharon
git checkout main              # jewellery, watches, photographs, and auctions
git checkout without-jewelry   # the site and the administrator only, no products
```

## What the administrator can do

Sign in with the email and password above, then open `/admin`. Only the `admin` role can see these pages.

| Section | Access |
|---|---|
| Desk | Recent activity, the look of the site, homepage billboards, ended auctions |
| Overview | Visits, the categories people look at most, how many pieces are on the site |
| Revenue | Charts and a ledger for each month and each year, with amount, date, and time |
| Account requests | New applications. Approve and open an account, or reject it |
| Accounts | Each person's file: name, phone, country, address, postal code, document type and number, the document photograph, the three face scans and their result, suspension |
| Products | Add a piece, edit it, hide it, restore it, crop a photograph, attach a video file or a YouTube link, and record authenticity and a laboratory when one was entered |
| Ended auctions | Extend an unsold piece by minutes, hours, or days. A relist creates a new piece. Closing early, with a reason, stays in the ledger |
| Messages | Support notes from customers |
| Test payments | Status of sandbox payments |
| Mail | Status of the house letter queue |

Suspending a member closes their session immediately. The administrator cannot be created by public sign-up.

## What a customer gets

- A home page, jewellery categories, and a watch category
- A page for each piece, with the time remaining. Price and clock update without reloading the page, and the scroll position stays where it was
- A bid is stored only when it is higher than the current bid. An invalid bid is not kept in the history
- A bid in the final minute extends the sale a limited number of times
- When fifty or more people are in one auction, each person waits ten seconds between bids
- When time runs out, the winner is recorded once, in one step
- A watchlist
- Support from the icon at the bottom of the page
- Forgot password: a six-digit code, valid for fifteen minutes, then a new password
- A sandbox payment desk: Visa, Mastercard, American Express, PayPal, iDEAL, Apple Pay, or Google Pay. The full card number is never collected
- Delivery: in-person collection, with no address and no postal code, or remote delivery to a full address with a postal code
- On watches, the jewellery-only stone filter is not shown

A customer cannot sign in until the administrator has approved the request.

## Security layers

Identity verification at account creation is one of these layers, not the only one.

1. **I'm not a robot.** Sign-in and account creation are refused without the reCAPTCHA tick. The server checks the token with Google. The token is not kept on the page.
2. **Identity document.** The country is chosen from a sorted list, with the English name and a flag. European countries require the national identity-card number and a photograph of the card. Every other country requires the passport number and a photograph of the passport photo page. The camera frame is cropped to that document's proportions. If the text cannot be read, the photograph is taken again. If the device has no camera, a link is emailed so the photograph can be taken on a phone.
3. **Three face scans.** Right profile, front, then left profile. An on-device model must score the face at least 85% as a live person and estimate the age at about 18 or older. A still photograph, a mask, or more than one face is refused. The scans and the result stay on the account request. This is not a government identity check and not an Amazon cloud service. The administrator sees the photographs before the account is opened.
4. **Desk approval.** A new account stays under review. Sign-in is closed until it is approved or rejected.
5. **Password.** Passwords are hashed with Better Auth. The administrator password printed in this file belongs to this GitHub snapshot. Change it inside the account before a public deployment.
6. **Rate limits.** Repeated attempts to sign in, send mail, or upload are counted.
7. **Browser.** A content-security policy, a ban on being framed by another site, and the camera closed except for this site.
8. **Auction data.** Bids are append-only. A lot has one active sale, and that record is not deleted after it is written. A finished lot is not reopened. Extend works only for an unsold lot that never received a bid. A relist creates a new lot id. Simultaneous bids are written under the lock on that row.
9. **Bank card.** The full card number is not stored. If the field is filled in, only the last four digits are kept.
10. **Mail.** Links inside a letter are built from the official origin, never from an address the browser sends. The mail secret, the reCAPTCHA secret, and the Gmail password are not in this repository.

## Technology

The application logic is **TypeScript**. The languages are split by the job they do, not by giving each page a different language.

### Frontend — what the browser shows

| Language / tool | Job |
|---|---|
| TypeScript and TSX | Pages, the sign-in form, lot cards, the desk, and the interface logic |
| React 19 | Building that interface and updating it without a jump |
| Tailwind CSS | Colour, space, type, and layout |
| HTML | The document shell, and the body of letters sent to a customer |
| TanStack Router and TanStack Start | Routes (`/`, `/login`, `/admin`, `/pay/...`) and the first render on the server |

### Backend — what the server does

| Language / tool | Job |
|---|---|
| TypeScript on Node.js 22 | Auctions, accounts, letters, the sandbox payment desk, document and face checks, and the scheduler |
| SQL | Tables, the bid lock, and rules that must hold even if application code is wrong |
| PostgreSQL | The real database on the live site. On your own computer, if `DATABASE_URL` is unset, in-memory PGLite takes its place and disappears when the server stops |
| Better Auth | Creating an account, signing in, the session, and signing out |
| Zod | Checking every server input before it reaches the database |
| Vite | The development server and the production build |
| Nitro | The server of the published build |

The live site is [goharon.grok.me](https://goharon.grok.me). Letters leave through a queue: sign-in, a win, a missed payment window, email confirmation, welcome, account approval, payment, and the password-reset code. See [`docs/MAIL.md`](docs/MAIL.md).

## Run it on your own computer

Node.js 22. Install once, then start the server.

```bash
git clone https://github.com/mmrbrahmatibaher-wq/Goharon.git
cd Goharon
git checkout main
npm install
npm run dev
```

The site opens at `http://localhost:8080`. For the empty edition, check out the other branch before `npm install`:

```bash
git checkout without-jewelry
```

For a database that survives a restart, copy `.env.example` to `.env.local`, set `DATABASE_URL`, and migrate.

```bash
cp .env.example .env.local
npm run db:migrate
npm run dev
```

Then sign in with `goharon.team@gmail.com` and `goharon.team.2026`.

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
| `src/routes` | Pages: home, auction, account, desk, payment, forgot password, face scan, document photograph |
| `src/lib/maison` | Auction logic, catalogue, mail, sandbox payment, identity checks |
| `src/lib/maison/edition.ts` | Whether this checkout installs the catalogue or leaves the sale room empty |
| `src/lib/maison/catalog30.server.ts` | Jewellery and watches installed only on `main` |
| `src/components` | Forms, the shell, the document camera, the face scan |
| `migrations` | Database schema, in numeric order |
| `public/maison` | Piece photographs |
| `docs` | Mail, migrations, restore, and the image at the top of this page |

## What is not in git

- `.env`, `.env.local`, and any secret
- The Gmail password, the Apps Script secret, and the reCAPTCHA secret
- Card numbers. The legacy column is dropped by the purge migration
- `node_modules`

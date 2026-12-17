# Goharon transactional email — Canva designs

Canva account connected: Mohammad mahdi Rahmati baher (ready). No browser fallback used.
Nothing was sent; delivery not activated.

## Primary (Canva Email format) — deliver these first

### 1) Successful sign-in (member + admin wording on one artboard)
- **Title:** Goharon — Successful sign-in email
- **Design ID:** `DAHaOClv6t0`
- **Edit:** https://www.canva.com/d/CCMzojhMYpDdTXR
- **View:** https://www.canva.com/d/8Ff79tKIBcHivHc
- **Type:** email
- **Verified copy:** Welcome back; session time/device examples; member body; Administrator Accounts house-desk variant; CTA OPEN YOUR ACCOUNT; footer only Goharon · Fine Jewelry Auctions · https://ghoharon.grok.me
- **Local preview:** `previews/signin-email.pdf`, `previews/signin-media.png`, `previews/signin-after-logo.png`

### 2) Auction winner (finalized unique result)
- **Title:** Goharon — Auction winner email
- **Design ID:** `DAHaOI70KCk`
- **Edit:** https://www.canva.com/d/zV2RYEYWvHGfQBH
- **View:** https://www.canva.com/d/MEhIM6tHZlEfwHF
- **Type:** email
- **Verified copy:** Congratulations; example lot/price/sale ref; unique and final; never ask for card numbers; CTA VIEW AUCTION RESULTS → account (not payment); no fees
- **Local preview:** `previews/winner-email.pdf`, `previews/winner-media.png`, `previews/winner-after-logo.png`

## Secondary (brand-faithful Canva Docs comps — ivory/ink copy comps)

Created with create-design for stricter palette/copy; type is **doc**, not email. Useful as copy/layout comps; production should still use HTML skeletons.

### Sign-in doc
- **Design ID:** `DAHaODBUxWY`
- **Edit (short):** https://canva.link/x6aary9ss6e91cb
- **Edit:** https://www.canva.com/d/6pZCS-N2YD7nDWj
- **View:** https://www.canva.com/d/rny-mmdv8X1I98S
- CTA linked to https://ghoharon.grok.me/account; admin note included; logo asset applied.

### Winner doc
- **Design ID:** `DAHaOBmgXyE`
- **Edit (short):** https://canva.link/oryk1wb5brbtvdo
- **Edit:** https://www.canva.com/d/mCTEBB-QkGzpUJe
- **View:** https://www.canva.com/d/NWwcQC7lqX4KsZ6
- Fabricated Unsubscribe / [Company address] removed; logo asset applied; CTA → https://ghoharon.grok.me/account

## Logo asset in Canva
- Uploaded from https://ghoharon.grok.me/goharon-logo.png
- Canva asset ID: `MAHaOGIA-SE`
- Local: `assets/goharon-logo.png`

## Manual polish in Canva editor (API limits)
Email templates are responsive pages: API cannot change background colors, font family, or add new text boxes. Primary email artboards may show a gold or blue header bar from generation — align header/footer to ivory `#f7f4ee` / ink `#171714` / gold accent `#b49a62` manually, and replace any cropped header mark with the full wordmark (Uploads → Goharon logo) at ~180px width.

## Coder handoff (preferred over image emails)
- Tokens: `design-tokens.json`
- Copy/subjects/plain text: `copy/signin.json`, `copy/winner.json`
- Live-text HTML guidance: `html-guidance/INTEGRATION.md`
- Skeletons: `html-guidance/skeleton-signin.html`, `html-guidance/skeleton-winner.html`

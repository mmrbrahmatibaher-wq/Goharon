# Goharon transactional email — HTML integration (coder)

Prefer **live HTML + plain text** over sending the Canva canvas as an image.
Canva designs are the visual / copy reference and editable artboards; production
mail should use table-based HTML with the real logo asset.

## Origin and logo

- Canonical origin: `https://ghoharon.grok.me` (pass the deploy origin into templates).
- Logo URL: `{origin}/goharon-logo.png` (also at handoff `assets/goharon-logo.png`).
- Logo `<img>`: `width="180"`, `alt="Goharon"`, `style="display:block;width:180px;max-width:60%;height:auto;border:0"`.
- Never invent support addresses, social icons, or maison names other than Goharon.

## Tokens

See `../design-tokens.json`. Ivory `#f7f4ee` outer, white/paper card, ink `#171714`
body, gold `#b49a62` for rules/links only (not large body text).

## Structure (600px card)

1. Hidden preheader div (display:none).
2. Outer table full width, ivory bg.
3. Inner card max-width 600, white, padding ~40/36.
4. Header: logo link to `{origin}/` + 1px `#e4dccb` rule (optional thin gold `#b49a62` accent rule).
5. H1 serif ~28px ink; body sans 16px / 1.7.
6. CTA: ink button, white uppercase tracked label, href trusted domain only.
7. Footer: muted 12px; account preferences + conditions of sale links only if those routes exist — do not fabricate addresses.

## Templates to implement

| Kind | Subject | CTA |
|------|---------|-----|
| Sign-in member | Welcome back to Goharon — new sign-in recorded | `{origin}/account` |
| Sign-in admin | Welcome back to the Goharon house desk — new administrator session | `{origin}/admin` |
| Auction winner | You won {lotLabel} | `{origin}/account` (results / account — **not** a payment link in this deliverable) |

Full English copy + plain-text: `../copy/signin.json`, `../copy/winner.json`.

## Session fields

Include Time / Device **only when the auth session actually provides them**.
Omit the whole line (or the whole Session details block) when unknown — never fake.

## Winner rules

- Congratulates a **finalized unique** result only.
- Placeholders for name / lot / price must be labeled as examples in design comps;
  production substitutes real values.
- No made-up fees; no card/PAN asks; no payment CTA in this design pack
  (existing code may still have pay flows — keep design pack CTA as account/results).

## Existing code touchpoints

- Worktree templates: `app/src/lib/maison/mail/templates.ts` (welcome + winner layout).
- Sign-in notification is **new** relative to welcome — add `signInLetter({ role, name, email, origin, signedInAt?, deviceSummary? })`.
- Do **not** activate delivery / send from this design task.

## Accessibility

- Text contrast: ink on ivory/white.
- Meaningful alt on logo.
- CTA is a real `<a href>`, not an image map.
- `@media (max-width:620px)` tighten padding and H1 size.

# SPEC · NWP-201 — Issue virtual cards from the console

> Written before any code, then used as the build brief.
> Load it as context when you build: `@docs/specs/NWP-201-issue-cards.md`

**Ticket:** [NWP-201](../tickets/NWP-201.md)
**Author:** Mitchell Moses, with Claude Code
**Status:** building

## Problem

Ops issues virtual cards by messaging the platform team, who create them by hand. It takes hours, happens 12–20 times a week, and last month two cards went out with the wrong spend limit because the request lived in a Slack thread. Marcus wants ops to issue, list and check cards in the console themselves.

## Current state

All paths are under `build-battle/merchant-console/`.

- `src/data/store.ts` — in-memory store on `globalThis` with `merchants`, `payments`, `refunds`, `disputes`, `payouts`. No cards.
- `src/data/types.ts` — domain types. `Currency` is `"USD" | "EUR" | "GBP"`. `Merchant` carries its own `currency` and `timezone`. No card types existed; this spec adds `Card`, `CardStatus`, `CardAction`, `CardCategory`, `CardEvent`.
- `src/data/merchants.ts` — `merchants` and `merchantById`. Each merchant has a home currency, which is the sensible default for a card (the ticket's "pick the wrong currency").
- `src/data/queries.ts` — the one query builder (`filterPayments`, `queryPayments`) plus `paymentById`-style lookups. Card lookups sit beside them.
- `src/lib/money.ts` — `formatMoney` (display only) and `parseAmountToMinorUnits` (boundary parse of "250.00" to `25000`). Reused, not rewritten.
- `src/lib/dates.ts` — `formatDate` (table dates, UTC) and `formatInZone` (merchant timezone). Reused.
- `src/components/` — `Button`, `Input`, `Select`, `Drawer` (Radix dialog), `Badge`, `Table`, `Divider`. There is no `Dialog` component, despite `.claude/rules/components.md` listing one; `Drawer` is the dialog.
- `src/components/ui/payments/StatusBadge.tsx` — status-to-badge table. Card statuses are added to it instead of writing a second badge.
- `src/app/payments/[id]/page.tsx` — the detail-page pattern (back link, header, `<dl>` of fields, a timeline). The card detail follows it.
- `src/app/api/payments/route.ts` — route handlers are thin and return JSON.
- `src/app/siteConfig.ts`, `src/components/ui/navigation/AppSidebar.tsx` — nav. `/cards` is added.

## Domain rules

| Rule | Source | What breaks if ignored |
| --- | --- | --- |
| "Money is integer minor units. `$250.00` is `25000`." | `merchant-console/CLAUDE.md` | Limits drift; the wrong-limit incident repeats |
| "The full number is returned exactly once, in the creation response. After that, last four only." | `merchant-console/CLAUDE.md`, `ORG-STANDARDS.md` #8 | A PAN leaks into lists, logs or client state |
| "Generated numbers use the `4242` test BIN and a valid Luhn check digit." | `.claude/rules/cards.md` | A number could resemble a real card |
| "Status is a state machine: `active ⇄ frozen`, either to `cancelled`, and `cancelled` is terminal." | `merchant-console/CLAUDE.md` | A cancelled card comes back to life |
| "Anything from the client … is checked against an allowlist" | `ORG-STANDARDS.md` #7 | Bad limits and currencies reach the store |
| "Generate on the server." | `.claude/rules/cards.md` | Numbers produced in the browser |
| "Tailwind only. No inline `style` attributes" | `.claude/rules/components.md` | Spend bar can't use `style={{width}}`; use `<progress>` |

## Approach

Pure card logic lives in one module, `src/lib/cards.ts`, with no framework imports: the Luhn check digit, the number generator, the status transition table, and `parseIssueCardInput`, which turns an untrusted JSON body into a validated `IssueCardInput` or an error. Store access lives in `src/data/cards.ts`: list, look up, issue and change status. Route handlers in `src/app/api/cards/` are thin shells over those two. The UI is server-rendered pages for the list and the detail, plus two small client components: the issue dialog and the status actions.

Status is a table, `TRANSITIONS: Record<CardStatus, Partial<Record<CardAction, CardStatus>>>`, not a chain of `if`s. A missing entry means the action is not allowed, so `cancelled: {}` makes it terminal by construction. Every change appends a `CardEvent`, which gives ops the card's history.

Issuing is idempotent. The dialog sends an `Idempotency-Key` header generated once per form; a repeat of the same key returns the original card with `replayed: true` and **no number**, so a double click never creates a second card and never re-reveals the first.

**Considered and rejected:**
- *Storing the full number and masking on read.* Rejected: the rule is "never persist", and a masked read path is one bug away from a leak.
- *Converting "250.00" to minor units on the server.* Rejected: the API contract is minor units, matching every other amount in the store. The form converts once with the existing `parseAmountToMinorUnits`, and the server validates that it got a safe integer in range.
- *Rejecting a card whose currency differs from the merchant's.* Rejected: the ticket allows any of USD, EUR or GBP. The form defaults to the merchant's currency and warns when ops picks a different one.

## File map

| File | Add or change | Why |
| --- | --- | --- |
| `src/data/types.ts` | Change | `Card`, `CardStatus`, `CardAction`, `CardCategory`, `CardEvent` |
| `src/lib/cards.ts` | Add | Luhn, generator, transition table, input parsing, `maskCardNumber` |
| `src/lib/cards.test.ts` | Add | Luhn, generator, transitions, validation |
| `src/data/store.ts` | Change | `cards` array and idempotency keys |
| `src/data/cards.ts` | Add | `listCards`, `cardById`, `issueCard`, `applyCardAction`, three seed cards |
| `src/app/api/cards/route.ts` | Add | `GET` list, `POST` issue |
| `src/app/api/cards/[id]/route.ts` | Add | `GET` one, `PATCH {action}` |
| `src/app/cards/page.tsx` | Add | List with empty state |
| `src/app/cards/issue-card-dialog.tsx` | Add | Issue form and one-time reveal |
| `src/app/cards/card-actions.tsx` | Add | Freeze, unfreeze, cancel without a reload |
| `src/app/cards/[id]/page.tsx` | Add | Detail, spend bar, history |
| `src/components/ui/payments/StatusBadge.tsx` | Change | Card statuses |
| `src/app/siteConfig.ts`, `AppSidebar.tsx` | Change | Nav link |

## Plan

1. **Pure card logic and its tests** — done when: `npm test` passes with tests for Luhn, the 4242 generator, every transition, and every validation rejection.
2. **Store and routes** — done when: `curl` shows a `POST` returning the full number once, the list and `GET` showing only last four, each invalid body returning 400, a replayed key returning `replayed: true` without a number, and `PATCH cancel` then `unfreeze` returning 409.
3. **Read the server diff** — done when: no float, no full number in the store, no second query builder.
4. **List, dialog, detail** — done when: in the browser a card is issued, its number is shown once, it appears masked in the list, and its detail shows spend against the limit.
5. **Stretch: actions, spend bar, category, empty and error states** — done when: freeze and unfreeze update the list without a reload, and the bar turns amber past 80%.

## Verification

| Acceptance criterion | How it is proven |
| --- | --- |
| Issue a card | Browser: submit the dialog, card appears in the list |
| Card list | Browser: `/cards` shows nickname, merchant, `•••• 1234`, limit, status, created date |
| Card detail | Browser: open a card, see the record and "spent of limit" |
| Generated numbers | Unit tests: 4242 prefix, 16 digits, valid Luhn over many draws |
| Reveal once | `curl`: number only in the `POST` response; `GET` routes and replays have none; browser: closing the success screen clears it |
| Server-side validation | Unit tests plus `curl`: each bad body returns 400 |

## Risks

- **The dev server keeps an old store on `globalThis`** that has no `cards`. Restart the dev server after the store change.
- **Seed cards** are added to show spend against a limit. They are new seed data, not edits to existing data.

## Out of scope

- Persistence (NWP-203), auth, real card network calls, and editing a limit after issue (NWP-202).

## Open questions

- None blocking. A card's currency is allowed to differ from its merchant's; the form warns rather than blocks.

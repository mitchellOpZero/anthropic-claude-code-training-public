# Payments list and filters

The table ops use to find a payment: every payment across merchants, 20 per page, newest first.

## Sub-features

- **Search** by payment id, description, card last four or merchant name. Submits on Enter.
- **Status filter:** All statuses, Captured, Authorized, Refunded, Disputed, Failed.
- **Merchant filter:** All merchants or one merchant.
- **Pagination:** Previous and Next, with "N payments · page X of Y" beneath the table.
- **Empty state:** "No payments match these filters".

## How to get to it (user POV)

1. Click **Payments** in the sidebar, or open `/payments`.
2. Type in the search box and press Enter, or pick from the two dropdowns. Filters live in the URL (`?status=disputed&merchantId=mch_04&search=...&page=2`).

Columns in order: Payment, Merchant, Description, Method, Date, Amount, Status.

## Driving it with the harness

No journey yet. Handles: the search field is `input[name=search]`; the dropdowns are the two `[role=combobox]` buttons in the filter bar (status first, merchant second) with `[role=option]` items; the count line is the `p` containing "payments · page".

Proof of a working filter: the count line matches `total` from `GET /api/payments` with the same query string, and every visible row carries the chosen status or merchant. Seed data is deterministic: 1,658 payments, 33 of them disputed.

## Gotchas

- The page builds its filters by hand instead of calling `parseFilters`, so `from` and `to` in the URL affect `/api/payments` but not the page.
- Sorting by amount compares amounts as text (`src/data/queries.ts`), so it is wrong for amounts of different lengths. The page has no sort control; the API accepts `sort=amount`.

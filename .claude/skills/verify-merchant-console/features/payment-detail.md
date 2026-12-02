# Payment detail

One payment's full record: amount, status, merchant, method, timestamps in UTC and in the merchant's timezone, refunds, any dispute, and a timeline.

## Sub-features

- **Header:** formatted amount, currency, status badge, payment id.
- **Fields:** Merchant, Description, Method (`visa •••• 1234` for cards), Created (UTC), Created in the merchant's timezone, Refunded.
- **Timeline:** created, captured, refunds and dispute events in time order.

## How to get to it (user POV)

1. Open `/payments` and click a payment id in the first column.
2. **← All payments** returns to the list.

## Driving it with the harness

No journey yet. Navigate with `page.goto("/payments/pay_001610")` or click `{ role: "link", name: "pay_001610" }` from the list. Fields are `dt`/`dd` pairs; read a value by finding the `dt` text.

Proof: the header amount equals `formatMoney` of the payment's minor-unit `amount` from `GET /api/payments?search=<id>`, and the two Created values describe the same instant.

## Gotchas

- An unknown id returns the 404 page, not an empty detail.
- Card payments show only the last four. No full number exists anywhere in payment data.

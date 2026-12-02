# Merchant console feature map

What an ops user can do in the console, how to reach it, and how to prove it works. One file per feature. Update a file when its feature changes; add a file when a new route appears in `src/app/`.

| Feature | Route | File | Journeys |
| --- | --- | --- | --- |
| Virtual cards | `/cards`, `/cards/<id>` | [cards.md](cards.md) | `issue-card.mjs`, `issue-card-retry.mjs` |
| Payments list and filters | `/payments` | [payments.md](payments.md) | none yet |
| Payment detail | `/payments/<id>` | [payment-detail.md](payment-detail.md) | none yet |
| Payments export | Export button on `/payments` | [payments-export.md](payments-export.md) | none yet |

Not mapped yet: `/overview` (with its Merchants and Monitoring tabs), `/disputes`, `/payouts`.

Cards exist only on branches that include NWP-201. `bin/doctor.mjs` says whether the checkout being served has them.

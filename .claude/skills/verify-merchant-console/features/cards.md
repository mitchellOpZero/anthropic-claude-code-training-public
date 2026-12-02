# Virtual cards

Ops issue single-merchant virtual cards with a spend limit, see every issued card, and open one to check its spend and history.

## Sub-features

- **Issue a card:** a dialog takes nickname, merchant, spend limit, currency and category lock.
- **One-time reveal:** the full number shows once on the "Card issued" screen, then only `•••• 1234`.
- **Card list:** columns in order are Nickname, Merchant, Number, Category, Spend limit, Status, Created, Actions.
- **Row actions:** Freeze, Unfreeze, Cancel (Cancel asks for a second confirming click). The row updates without a page reload.
- **Card detail:** spend against the limit with a bar that turns amber past 80%, record fields, and a history of status changes.

## How to get to it (user POV)

1. Click **Cards** in the sidebar, or open `/cards`.
2. Press **Issue card** at the top right. Fill the form and press **Issue card** in the dialog.
3. Copy the number from the "Card issued" screen and press **Done**.
4. Click a nickname in the list to open `/cards/<id>`.

Three seed cards exist after every restart: `card_seed01` (USD, 86% spent, active), `card_seed02` (GBP, 7% spent, active), `card_seed03` (EUR, frozen).

## Driving it with the harness

```bash
node .claude/skills/verify-merchant-console/journeys/issue-card.mjs
```

Handles: `#card-nickname`, `#card-merchant`, `#card-limit`, `#card-currency`, `#card-category`; the limit preview is `[role=dialog] form [aria-live]`; the revealed number is `[aria-labelledby=issued-number-label]`; row buttons are labelled `Freeze <nickname>`, `Unfreeze <nickname>`, `Cancel <nickname>`; the spend bar is the page's only `progress` element.

Proof of a working issue: the row appears with `•••• <last4>` and the entered limit, `GET /api/cards` grew by exactly one, the stored `spendLimit` is the integer minor-unit value, and the full number appears nowhere on the page or in any API response.

Not yet covered by a journey: freeze and unfreeze from the list, the cancel confirmation, the detail page and its amber threshold, the empty list.

## Gotchas

- **`issue-card-retry.mjs` failed on commit `42448ea` and passes from `3320a99`.** Before the fix, a retry after a lost response kept the first limit without saying so. Now a reused key with different details returns 409 and the dialog shows the existing card with its limit.
- **A limit with a decimal comma (`250,50`) is rejected** with a field error. Commas are accepted only as thousands separators.
- **The first Escape or backdrop click on the "Card issued" screen only warns** when the number has not been copied. A second one closes. Headless Chrome cannot copy to the clipboard, so a journey that closes that screen without pressing Done needs two presses.
- **A refused action refreshes the row** and keeps the server's message beside it.
- **Nicknames with control or invisible characters are rejected** by the server with 400.
- The empty list state cannot be reached, because seed cards always exist.
- `page.choose` waits for the option list to close. If a dropdown is still open, the next click lands on the overlay.

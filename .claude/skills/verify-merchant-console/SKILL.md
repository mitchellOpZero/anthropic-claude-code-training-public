---
name: verify-merchant-console
description: Drive the Northwind merchant console (the Next.js web app in build-battle/merchant-console) the way an ops user does, in headless Chrome, and capture proof. Use when a change to the console needs to be shown working in the real app, when asked to verify, prove or smoke-test a console feature, or before claiming a UI ticket is done.
---

# Verify the merchant console

A scripted way to launch the console, drive it with real clicks and typing, and leave evidence behind. Unit tests (`npm test`) cover the pure helpers in `src/lib/`. This covers everything a user touches.

All commands run from the repository root. `$S` is `.claude/skills/verify-merchant-console`. The harness needs Node 22+ and Google Chrome, and installs nothing.

## Surfaces

- **Primary: the web UI** on `/overview`, `/payments`, `/payments/<id>`, `/disputes`, `/payouts`, `/cards`, `/cards/<id>`.
- **Secondary: the JSON API** under `/api/payments`, `/api/payments/export`, `/api/cards`, `/api/cards/<id>`. Use it to check side effects, not as a substitute for the user path.
- No auth. Data is an in-memory store seeded at boot, so every restart resets it and nothing needs seeding.

## Launch

```bash
node $S/bin/launch.mjs
```

It ends with `READY: app http://localhost:<port>  Chrome debug port :<port>`. Ready means `GET /api/payments` returned seeded rows and Chrome's debug port answers, not only that a process is up.

- **Isolation: one dev server per checkout.** Two `next dev` processes in one checkout fight over `.next`. If a dev server is already running from this checkout, launch adopts it, says so, and cleanup leaves it running. Otherwise it starts `npx next dev -p 3310` and owns it. To run two instances side by side, use two git worktrees.
- An adopted server may hold cards and edits from earlier work. For a clean store, stop that server yourself and launch again.
- Override ports with `VERIFY_PORT` and `VERIFY_CDP_PORT`, and the browser with `CHROME_BIN`.
- If `node_modules` is missing, launch stops and tells you to run `npm install` in `build-battle/merchant-console`.

## Doctor

```bash
node $S/bin/doctor.mjs
```

Read-only. Run it first whenever something looks off. It prints the branch and commit being served, whether the server was started or adopted, and whether the cards feature exists on this checkout. It exits non-zero if the server is dead, the port is not served from this checkout, the app has no seeded data, or Chrome is gone.

## Drive

Journeys are plain Node scripts in `$S/journeys/`. Run one:

```bash
node $S/journeys/issue-card.mjs
```

Each prints `PASS`/`FAIL` lines, exits 0 or 1, and writes evidence. To drive something new, copy a journey and use the driver in `$S/bin/lib/page.mjs`:

```js
import { newEvidenceDir } from "../bin/lib/env.mjs"
import { makeReport, openPage } from "../bin/lib/page.mjs"

const page = await openPage()
await page.goto("/cards")
await page.click({ role: "button", name: "Issue card" })   // by visible text or aria-label
await page.type("#card-nickname", "Ad spend")              // real key input into a field
await page.fill("#card-limit", "250.00")                   // replace what is already there
await page.choose("#card-merchant", "Halcyon Studio")      // open a dropdown, click the option
await page.press("Escape")
const text = await page.text("[role=dialog] form [aria-live]")
const res = await page.api("/api/cards")                   // { status, body }, fetched inside the page
await page.screenshot(`${dir}/list.png`)
await page.close()
```

Locators are a CSS selector, `{ role: "button" | "link" | "option", name }`, or `{ text }`, each optionally with `within: "<css>"`. Clicks and typing are real input events at the element's coordinates, so disabled buttons, covered elements and focus traps behave as they do for a person. Do not set React state or call internal setters to get past a step.

Stable handles in this app:

- **Dropdowns** are Radix selects. The trigger has an id (`#card-merchant`, `#card-currency`, `#card-category`) and options are `[role=option]`. `page.choose` handles both steps.
- **Dialogs** are `[role=dialog]`. The submit button is `form button[type=submit]`.
- **Row actions** carry the row's name in their label, for example `Freeze Ad spend Q3`.
- **Errors** from the server render in `[role=alert]`.
- **Tables** are `tbody tr`. Read cells by position; the feature files list the column order.

## Evidence

Every journey writes a folder under `build-battle/merchant-console/.verify/evidence/<timestamp>-<journey>/` containing `result.json` (each step and check with what was observed) and screenshots. The folder is git-ignored.

A proof must:

- Go through the page a user would use. `page.api` is for confirming the side effect afterwards.
- Record the action and the resulting state, not only the final screen.
- Check the side effect in the store (`GET /api/...`) as well as what is visible.
- **Never write a full card number to evidence.** Check it in memory (16 digits, `4242` prefix, Luhn) and record only the last four. Do not screenshot the "Card issued" screen.
- Use no mocks, with one allowed stand-in: wrapping `window.fetch` to drop a response, to simulate a lost network reply.

A journey that fails because the app is wrong stays failing. Record why in the feature's Gotchas. Never weaken a check to make it pass.

## Cleanup

```bash
node $S/bin/cleanup.mjs
```

Stops the Chrome it started, and the dev server only if launch started it. It kills by recorded process id, never by name. It removes the Chrome profile and the instance record and keeps `.verify/evidence/`. Run it after every run, including failed ones.

## Helpers

| Script | Does |
| --- | --- |
| `bin/launch.mjs` | Start or adopt the dev server, start headless Chrome, record both in `.verify/instance.json` |
| `bin/doctor.mjs` | Read-only health check of the recorded instance |
| `bin/cleanup.mjs` | Stop what launch started, keep evidence |
| `bin/lib/page.mjs` | The driver: `openPage()` and `makeReport()` |
| `bin/lib/env.mjs` | Paths, instance record, readiness checks |
| `journeys/issue-card.mjs` | Issue a card through the dialog and find it masked in the list |
| `journeys/issue-card-retry.mjs` | Lost response, corrected limit, resubmit: the screen must state the limit that actually exists |

## Feature map

`features/README.md` indexes what a user can do in the console and which journeys cover it. A proof that drives one entry point is incomplete when the map lists others for the same feature.

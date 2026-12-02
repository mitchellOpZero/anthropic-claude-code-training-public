#!/usr/bin/env node
// Journey: an ops user issues a card from /cards and finds it, masked, in the list.
import { newEvidenceDir } from "../bin/lib/env.mjs"
import { makeReport, openPage } from "../bin/lib/page.mjs"

const dir = newEvidenceDir("issue-card")
const report = makeReport("issue-card")
const page = await openPage()
const nickname = `Verify ${Date.now().toString(36)}`
const luhn = (n) => [...n].reverse().reduce((sum, c, i) => { let d = Number(c); if (i % 2) { d *= 2; if (d > 9) d -= 9 } return sum + d }, 0) % 10 === 0
let exit = 1
try {
  await page.goto("/cards")
  const before = (await page.api("/api/cards")).body.cards.length
  report.step("opened /cards", { cardsBefore: before })

  await page.click({ role: "button", name: "Issue card" })
  await page.waitFor("[role=dialog] #card-nickname")
  await page.type("#card-nickname", nickname)
  await page.choose("#card-merchant", "Halcyon Studio")
  report.expect("currency defaults to the merchant's", (await page.text("#card-currency")) === "GBP", { shown: await page.text("#card-currency") })
  await page.type("#card-limit", "250.00")
  await page.choose("#card-category", "Software")
  const preview = await page.text("[role=dialog] form [aria-live]")
  report.expect("form previews the limit before submit", preview.includes("£250.00"), { preview })
  await page.screenshot(`${dir}/1-form-filled.png`)

  await page.click("[role=dialog] form button[type=submit]")
  await page.waitFor({ text: "Card issued", within: "[role=dialog]" })
  const digits = (await page.text("[aria-labelledby=issued-number-label]")).replace(/\D/g, "")
  const last4 = digits.slice(-4)
  // The full number is checked here and never written to the evidence.
  report.expect("success screen shows a 16-digit 4242 number with a valid Luhn digit",
    digits.length === 16 && digits.startsWith("4242") && luhn(digits), { shown: `4242 •••• •••• ${last4}` })

  await page.click({ role: "button", name: "Done", within: "[role=dialog]" })
  await page.waitGone("[role=dialog]")
  await page.waitFor({ role: "link", name: nickname })
  const row = await page.evaluate(`[...document.querySelectorAll("tbody tr")].find((r) => r.textContent.includes(${JSON.stringify(nickname)})) && [...[...document.querySelectorAll("tbody tr")].find((r) => r.textContent.includes(${JSON.stringify(nickname)})).cells].map((c) => c.textContent.trim())`)
  report.expect("new card is in the list, masked", row?.[2] === `•••• ${last4}`, { row: row?.slice(0, 7) })
  report.expect("list shows the limit that was entered", row?.[4]?.replace(/\s/g, "").includes("£250.00"), { cell: row?.[4] })
  report.expect("full number is gone from the page", !(await page.evaluate(`document.documentElement.outerHTML.replace(/\\s/g, "").includes(${JSON.stringify(digits)})`)))
  await page.screenshot(`${dir}/2-list-after.png`)

  const after = await page.api("/api/cards")
  const stored = after.body.cards.find((c) => c.nickname === nickname)
  report.expect("exactly one card was created", after.body.cards.length === before + 1, { before, after: after.body.cards.length })
  report.expect("stored limit is integer minor units", stored?.spendLimit === 25000 && stored?.currency === "GBP", { spendLimit: stored?.spendLimit, currency: stored?.currency })
  report.expect("stored record and list response hold no full number", !JSON.stringify(after.body).includes(digits) && stored?.last4 === last4, { storedKeys: stored && Object.keys(stored) })
  report.expect("no uncaught page errors", page.consoleErrors.length === 0, { errors: page.consoleErrors })
  exit = report.finish(dir, { nickname, cardId: stored?.id })
} catch (error) {
  await page.screenshot(`${dir}/failure.png`).catch(() => {})
  report.expect("journey ran to the end", false, { error: String(error.message ?? error) })
  exit = report.finish(dir, { nickname })
} finally {
  await page.close()
}
process.exit(exit)

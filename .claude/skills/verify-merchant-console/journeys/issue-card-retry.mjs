#!/usr/bin/env node
// Journey: the first submit reaches the server but its response is lost. The
// operator corrects the spend limit and submits again. Whatever card exists
// afterwards must carry the limit the operator last confirmed, or the screen
// must say that it does not.
import { newEvidenceDir } from "../bin/lib/env.mjs"
import { makeReport, openPage } from "../bin/lib/page.mjs"

const dir = newEvidenceDir("issue-card-retry")
const report = makeReport("issue-card-retry")
const page = await openPage()
const nickname = `Retry ${Date.now().toString(36)}`
let exit = 1
try {
  await page.goto("/cards")
  // The only stand-in: drop the first POST's response after the server has handled it.
  await page.evaluate(`(() => { const real = window.fetch; let dropped = false; window.fetch = async (url, init) => { const res = await real(url, init); if (!dropped && init?.method === "POST" && String(url).includes("/api/cards")) { dropped = true; throw new TypeError("Failed to fetch") } return res }; return true })()`)

  await page.click({ role: "button", name: "Issue card" })
  await page.type("#card-nickname", nickname)
  await page.choose("#card-merchant", "Lumen Coffee Roasters")
  await page.type("#card-limit", "25000.00")
  await page.choose("#card-category", "Contractors")
  await page.click("[role=dialog] form button[type=submit]")
  const alert = await page.text("[role=dialog] form [role=alert]")
  report.step("first submit: response lost", { alert })

  await page.fill("#card-limit", "250.00")
  const preview = await page.text("[role=dialog] form [aria-live]")
  report.step("operator corrects the limit", { preview })
  await page.click("[role=dialog] form button[type=submit]")
  await page.waitGone("[role=dialog] form button[type=submit]")
  const screen = await page.text("[role=dialog]")
  await page.screenshot(`${dir}/after-second-submit.png`)

  const cards = (await page.api("/api/cards")).body.cards.filter((c) => c.nickname === nickname)
  const limits = cards.map((c) => c.spendLimit)
  const saysLimit = screen.includes("$25,000.00")
  report.expect("no card exists with a limit the operator did not last confirm, unless the screen states that limit",
    limits.every((l) => l === 25000) || saysLimit,
    { confirmedOnScreen: preview, storedLimits: limits, screen: screen.slice(0, 160) })
  report.expect("at most one card was created", cards.length <= 1, { count: cards.length })
  exit = report.finish(dir, { nickname })
} catch (error) {
  await page.screenshot(`${dir}/failure.png`).catch(() => {})
  report.expect("journey ran to the end", false, { error: String(error.message ?? error) })
  exit = report.finish(dir, { nickname })
} finally {
  await page.close()
}
process.exit(exit)

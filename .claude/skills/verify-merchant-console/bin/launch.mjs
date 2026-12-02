#!/usr/bin/env node
// Starts (or adopts) the merchant console dev server and a headless Chrome to drive it.
import { spawn } from "node:child_process"
import { existsSync, mkdirSync, openSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import {
  CHROME, alive, appDir, appReady, cdpReady, readState, serversForThisCheckout,
  statePath, until, verifyDir,
} from "./lib/env.mjs"

const PORT = Number(process.env.VERIFY_PORT ?? 3310)
const CDP_PORT = Number(process.env.VERIFY_CDP_PORT ?? 9340)

mkdirSync(verifyDir, { recursive: true })
const previous = readState()
if (previous && alive(previous.chromePid) && (await appReady(previous.port))) {
  console.log(`Already launched: app on :${previous.port}, Chrome debug port :${previous.cdpPort}`)
  process.exit(0)
}
if (!existsSync(join(appDir, "node_modules"))) {
  console.error(`No node_modules in ${appDir}. Run: npm install`)
  process.exit(1)
}
if (!existsSync(CHROME)) {
  console.error(`Chrome not found at ${CHROME}. Set CHROME_BIN to a Chrome or Chromium binary.`)
  process.exit(1)
}

// Two `next dev` processes in one checkout fight over .next, so adopt a running one.
let server = serversForThisCheckout()[0]
let startedServer = false
if (server) {
  console.log(`Adopting the dev server already running from this checkout on :${server.port} (pid ${server.pid}). Cleanup will leave it running.`)
} else {
  const log = openSync(join(verifyDir, "dev.log"), "w")
  const child = spawn("npx", ["next", "dev", "-p", String(PORT)], {
    cwd: appDir, detached: true, stdio: ["ignore", log, log],
  })
  child.unref()
  server = { pid: child.pid, port: PORT }
  startedServer = true
  console.log(`Started next dev on :${PORT} (pid ${child.pid}), log at .verify/dev.log`)
}
await until(() => appReady(server.port), { timeout: 90000, what: `GET :${server.port}/api/payments to return seeded rows` })

const chromeLog = openSync(join(verifyDir, "chrome.log"), "w")
const chrome = spawn(CHROME, [
  "--headless=new", `--remote-debugging-port=${CDP_PORT}`,
  `--user-data-dir=${join(verifyDir, "chrome-profile")}`,
  "--window-size=1280,900", "--no-first-run", "--no-default-browser-check", "about:blank",
], { detached: true, stdio: ["ignore", chromeLog, chromeLog] })
chrome.unref()
await until(() => cdpReady(CDP_PORT), { timeout: 30000, what: `Chrome debug port :${CDP_PORT}` })

writeFileSync(statePath, JSON.stringify({
  port: server.port, serverPid: server.pid, startedServer,
  cdpPort: CDP_PORT, chromePid: chrome.pid, launchedAt: new Date().toISOString(),
}, null, 2))
console.log(`READY: app http://localhost:${server.port}  Chrome debug port :${CDP_PORT}`)

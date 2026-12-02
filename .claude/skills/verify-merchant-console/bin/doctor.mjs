#!/usr/bin/env node
// Read-only: is the recorded instance worth driving?
import { execFileSync } from "node:child_process"
import { alive, appDir, appReady, cdpReady, ownsPort, repoRoot, requireState, serversForThisCheckout } from "./lib/env.mjs"

const state = requireState()
const checks = []
const check = (name, ok, detail = "") => checks.push({ name, ok, detail })

check("dev server process alive", alive(state.serverPid), `pid ${state.serverPid}`)
const mine = serversForThisCheckout()
check("port served from this checkout", mine.some((s) => s.port === state.port),
  `:${state.port} cwd must be ${appDir}; found ${JSON.stringify(mine)}`)
check("app usable (seeded payments)", await appReady(state.port), `GET :${state.port}/api/payments`)
check("Chrome process alive", alive(state.chromePid), `pid ${state.chromePid}`)
check("Chrome debug port answers", await cdpReady(state.cdpPort), `:${state.cdpPort}`)

const git = (...args) => execFileSync("git", ["-C", repoRoot, ...args], { encoding: "utf8" }).trim()
console.log(`checkout: ${git("rev-parse", "--abbrev-ref", "HEAD")} @ ${git("rev-parse", "--short", "HEAD")}${git("status", "--porcelain", "--", "build-battle") ? " (uncommitted app changes)" : ""}`)
console.log(`server: ${state.startedServer ? "started by launch" : "adopted (not ours to stop)"} on :${state.port}`)
for (const c of checks) console.log(`${c.ok ? "ok  " : "FAIL"} ${c.name}  ${c.detail}`)
const cardsRoute = await fetch(`http://localhost:${state.port}/api/cards`).then((r) => r.status).catch(() => 0)
console.log(`note: /api/cards answers ${cardsRoute} (${cardsRoute === 200 ? "cards feature present" : "cards feature absent on this checkout"})`)
process.exit(checks.every((c) => c.ok) ? 0 : 1)

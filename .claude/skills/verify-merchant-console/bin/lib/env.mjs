// Shared paths and state for the verification harness.
import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, realpathSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const here = dirname(fileURLToPath(import.meta.url))
export const repoRoot = resolve(here, "../../../../..")
export const appDir = realpathSync(join(repoRoot, "build-battle/merchant-console"))
export const verifyDir = join(appDir, ".verify")
export const statePath = join(verifyDir, "instance.json")
export const evidenceRoot = join(verifyDir, "evidence")
export const CHROME =
  process.env.CHROME_BIN ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

export function readState() {
  if (!existsSync(statePath)) return null
  return JSON.parse(readFileSync(statePath, "utf8"))
}

export function requireState() {
  const state = readState()
  if (!state) {
    console.error("No instance recorded. Run bin/launch.mjs first.")
    process.exit(2)
  }
  return state
}

export function alive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

function cwdOf(pid) {
  try {
    const out = execFileSync("lsof", ["-a", "-p", String(pid), "-d", "cwd", "-Fn"], { encoding: "utf8" })
    const line = out.split("\n").find((l) => l.startsWith("n"))
    return line ? realpathSync(line.slice(1)) : null
  } catch {
    return null
  }
}

/** Dev servers already listening whose working directory is this checkout's app. */
export function serversForThisCheckout() {
  let out = ""
  try {
    out = execFileSync("lsof", ["-iTCP", "-sTCP:LISTEN", "-P", "-n", "-Fpn"], { encoding: "utf8" })
  } catch {
    return []
  }
  const found = []
  let pid = null
  for (const line of out.split("\n")) {
    if (line.startsWith("p")) pid = Number(line.slice(1))
    if (line.startsWith("n") && pid) {
      const port = Number(line.split(":").pop())
      if (port && cwdOf(pid) === appDir && !found.some((f) => f.port === port)) found.push({ pid, port })
    }
  }
  return found
}

export function ownsPort(pid, port) {
  return serversForThisCheckout().some((s) => s.pid === pid && s.port === port)
}

export async function appReady(port) {
  try {
    const res = await fetch(`http://localhost:${port}/api/payments`)
    if (!res.ok) return false
    const body = await res.json()
    return Array.isArray(body.rows) && body.total > 0
  } catch {
    return false
  }
}

export async function cdpReady(cdpPort) {
  try {
    return (await fetch(`http://127.0.0.1:${cdpPort}/json/version`)).ok
  } catch {
    return false
  }
}

export function newEvidenceDir(name) {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-")
  const dir = join(evidenceRoot, `${stamp}-${name}`)
  mkdirSync(dir, { recursive: true })
  return dir
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export async function until(check, { timeout = 60000, every = 500, what = "condition" } = {}) {
  const end = Date.now() + timeout
  while (Date.now() < end) {
    const value = await check()
    if (value) return value
    await sleep(every)
  }
  throw new Error(`Timed out after ${timeout}ms waiting for ${what}`)
}

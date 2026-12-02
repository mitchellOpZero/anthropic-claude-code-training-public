#!/usr/bin/env node
// Stops only what launch started. Evidence under .verify/evidence is kept.
import { rmSync } from "node:fs"
import { join } from "node:path"
import { alive, readState, sleep, statePath, verifyDir } from "./lib/env.mjs"

const state = readState()
if (!state) {
  console.log("Nothing recorded; nothing to clean up.")
  process.exit(0)
}
const stopGroup = async (pid, label) => {
  if (!alive(pid)) return console.log(`${label} (pid ${pid}) already gone`)
  try { process.kill(-pid, "SIGTERM") } catch { process.kill(pid, "SIGTERM") }
  for (let i = 0; i < 20 && alive(pid); i++) await sleep(250)
  if (alive(pid)) { try { process.kill(-pid, "SIGKILL") } catch { process.kill(pid, "SIGKILL") } }
  console.log(`stopped ${label} (pid ${pid})`)
}
await stopGroup(state.chromePid, "Chrome")
if (state.startedServer) await stopGroup(state.serverPid, "dev server")
else console.log(`left the adopted dev server on :${state.port} running`)
rmSync(join(verifyDir, "chrome-profile"), { recursive: true, force: true })
rmSync(statePath, { force: true })
console.log(`evidence kept in ${join(verifyDir, "evidence")}`)

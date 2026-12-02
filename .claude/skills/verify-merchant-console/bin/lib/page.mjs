// A small driver over Chrome's debug protocol. Clicks and typing are real input
// events at real coordinates, so the page sees what it would from a person.
import { writeFileSync } from "node:fs"
import { requireState, sleep, until } from "./env.mjs"

export async function openPage() {
  const state = requireState()
  const base = `http://localhost:${state.port}`
  const target = await fetch(`http://127.0.0.1:${state.cdpPort}/json/new?about:blank`, { method: "PUT" }).then((r) => r.json())
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject })
  let nextId = 0
  const pending = new Map()
  const consoleErrors = []
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data)
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id) }
    if (msg.method === "Runtime.exceptionThrown") consoleErrors.push(msg.params.exceptionDetails.text)
  }
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId
    pending.set(id, (msg) => (msg.error ? reject(new Error(`${method}: ${msg.error.message}`)) : resolve(msg.result)))
    ws.send(JSON.stringify({ id, method, params }))
  })
  await send("Page.enable")
  await send("Runtime.enable")

  /** Evaluate an expression in the page and return its JSON value. */
  const evaluate = async (expression) => {
    const res = await send("Runtime.evaluate", {
      expression: `(async () => (${expression}))()`, awaitPromise: true, returnByValue: true,
    })
    if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description ?? res.exceptionDetails.text)
    return res.result.value
  }

  // A locator is a CSS selector, or { role, name } / { text, within } matched on visible text.
  const locate = (target) => {
    if (typeof target === "string") return `document.querySelector(${JSON.stringify(target)})`
    const within = target.within ? `document.querySelector(${JSON.stringify(target.within)})` : "document"
    if (target.role) {
      const selector = { button: "button,[role=button]", link: "a[href]", option: "[role=option]" }[target.role] ?? `[role=${target.role}]`
      return `[...(${within}?.querySelectorAll(${JSON.stringify(selector)}) ?? [])].find((el) => (el.getAttribute("aria-label") ?? el.textContent).trim() === ${JSON.stringify(target.name)})`
    }
    return `[...(${within}?.querySelectorAll("*") ?? [])].find((el) => el.children.length === 0 && el.textContent.trim() === ${JSON.stringify(target.text)})`
  }
  const describe = (target) => (typeof target === "string" ? target : JSON.stringify(target))

  const waitFor = (target, opts = {}) =>
    until(() => evaluate(`!!(${locate(target)})`), { timeout: 15000, every: 200, what: describe(target), ...opts })
  const waitGone = (target, opts = {}) =>
    until(() => evaluate(`!(${locate(target)})`), { timeout: 15000, every: 200, what: `${describe(target)} to disappear`, ...opts })

  const centre = async (target) => {
    await waitFor(target)
    const box = await evaluate(`(() => { const el = ${locate(target)}; el.scrollIntoView({ block: "center", inline: "center" }); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, disabled: !!el.disabled } })()`)
    if (box.disabled) throw new Error(`${describe(target)} is disabled`)
    return box
  }

  const click = async (target) => {
    const { x, y } = await centre(target)
    for (const type of ["mousePressed", "mouseReleased"]) {
      await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 })
    }
    await sleep(150)
  }

  const type = async (target, text) => {
    await click(target)
    await send("Input.insertText", { text })
    await sleep(100)
  }

  /** Replace a field's contents: focus it, select what is there, type over it. */
  const fill = async (target, text) => {
    await click(target)
    await evaluate(`(${locate(target)}).select()`)
    await send("Input.insertText", { text })
    await sleep(100)
  }

  const press = async (key) => {
    const codes = { Escape: 27, Enter: 13, Tab: 9 }
    for (const type of ["keyDown", "keyUp"]) {
      await send("Input.dispatchKeyEvent", { type, key, code: key, windowsVirtualKeyCode: codes[key] })
    }
    await sleep(150)
  }

  /** Choose from one of the console's dropdowns: open the trigger, click the option. */
  const choose = async (trigger, optionName) => {
    await click(trigger)
    await click({ role: "option", name: optionName })
    await waitGone("[role=listbox]")
  }

  return {
    base, evaluate, waitFor, waitGone, click, type, fill, press, choose, consoleErrors,
    exists: (target) => evaluate(`!!(${locate(target)})`),
    text: async (target) => { await waitFor(target); return evaluate(`(${locate(target)}).textContent.trim()`) },
    goto: async (path) => {
      await send("Page.navigate", { url: base + path })
      await until(() => evaluate(`document.readyState === "complete" && !!document.querySelector("main, section, h1")`).catch(() => false),
        { timeout: 60000, what: `${path} to load` })
      await sleep(500)
    },
    /** GET or send JSON from inside the page, so cookies and origin match a real user. */
    api: (path, init) => evaluate(`fetch(${JSON.stringify(path)}, ${JSON.stringify(init ?? {})}).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }))`),
    screenshot: async (file) => {
      const { data } = await send("Page.captureScreenshot", { format: "png" })
      writeFileSync(file, Buffer.from(data, "base64"))
      return file
    },
    close: async () => {
      await send("Target.closeTarget", { targetId: target.id }).catch(() => {})
      ws.close()
    },
  }
}

/** Collects named checks and writes them out as the proof. */
export function makeReport(journey) {
  const steps = []
  return {
    step: (name, detail) => { steps.push({ step: name, ...detail }); console.log(`- ${name}${detail ? " " + JSON.stringify(detail) : ""}`) },
    expect: (name, ok, detail = {}) => {
      steps.push({ check: name, ok: !!ok, ...detail })
      console.log(`${ok ? "PASS" : "FAIL"} ${name}${Object.keys(detail).length ? " " + JSON.stringify(detail) : ""}`)
    },
    finish: (dir, extra = {}) => {
      const failed = steps.filter((s) => s.ok === false)
      const result = { journey, passed: failed.length === 0, finishedAt: new Date().toISOString(), ...extra, steps }
      writeFileSync(`${dir}/result.json`, JSON.stringify(result, null, 2))
      console.log(`${result.passed ? "PASSED" : "FAILED"} ${journey} — evidence: ${dir}`)
      return result.passed ? 0 : 1
    },
  }
}

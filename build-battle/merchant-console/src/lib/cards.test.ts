import { describe, expect, it } from "vitest"
import { CardAction, CardStatus } from "@/data/types"
import {
  CARD_BIN,
  MAX_SPEND_LIMIT,
  availableActions,
  generateCardNumber,
  isCardAction,
  isValidLuhn,
  luhnCheckDigit,
  maskLast4,
  nextStatus,
  parseIssueCardInput,
  spendPercent,
} from "./cards"

describe("Luhn", () => {
  it("accepts a valid 4242 test number", () => {
    expect(isValidLuhn("4242424242424242")).toBe(true)
  })

  it("rejects a wrong check digit", () => {
    expect(isValidLuhn("4242424242424241")).toBe(false)
  })

  it("rejects anything that is not all digits", () => {
    expect(isValidLuhn("4242 4242 4242 4242")).toBe(false)
    expect(isValidLuhn("4242-4242-4242-4242")).toBe(false)
    expect(isValidLuhn("")).toBe(false)
  })

  it("computes the check digit for a partial number", () => {
    expect(luhnCheckDigit("424242424242424")).toBe("2")
  })
})

describe("generateCardNumber", () => {
  it("always draws a 16-digit 4242 number with a valid check digit", () => {
    for (let i = 0; i < 500; i++) {
      const number = generateCardNumber()
      expect(number).toMatch(/^\d{16}$/)
      expect(number.startsWith(CARD_BIN)).toBe(true)
      expect(isValidLuhn(number)).toBe(true)
    }
  })

  it("is deterministic with an injected digit source", () => {
    const sevens = () => 7
    expect(generateCardNumber(sevens)).toBe(generateCardNumber(sevens))
    expect(generateCardNumber(sevens).slice(0, 15)).toBe("424277777777777")
    expect(isValidLuhn(generateCardNumber(sevens))).toBe(true)
  })
})

describe("status transitions", () => {
  it("allows every documented transition", () => {
    expect(nextStatus("active", "freeze")).toBe("frozen")
    expect(nextStatus("active", "cancel")).toBe("cancelled")
    expect(nextStatus("frozen", "unfreeze")).toBe("active")
    expect(nextStatus("frozen", "cancel")).toBe("cancelled")
  })

  it("refuses actions that do not apply to the current status", () => {
    expect(nextStatus("active", "unfreeze")).toBeNull()
    expect(nextStatus("frozen", "freeze")).toBeNull()
  })

  it("treats cancelled as terminal", () => {
    const actions: CardAction[] = ["freeze", "unfreeze", "cancel"]
    expect(availableActions("cancelled")).toEqual([])
    for (const action of actions) {
      expect(nextStatus("cancelled", action)).toBeNull()
    }
  })

  it("lists the actions each live status offers", () => {
    const cases: [CardStatus, CardAction[]][] = [
      ["active", ["freeze", "cancel"]],
      ["frozen", ["unfreeze", "cancel"]],
    ]
    for (const [status, actions] of cases) {
      expect(availableActions(status).sort()).toEqual(actions.sort())
    }
  })

  it("recognises only real actions", () => {
    expect(isCardAction("freeze")).toBe(true)
    expect(isCardAction("unfreeze")).toBe(true)
    expect(isCardAction("cancel")).toBe(true)
    expect(isCardAction("delete")).toBe(false)
    expect(isCardAction(undefined)).toBe(false)
    expect(isCardAction(42)).toBe(false)
  })
})

describe("maskLast4", () => {
  it("shows only the last four digits", () => {
    expect(maskLast4("4242")).toBe("•••• 4242")
  })
})

describe("spendPercent", () => {
  it("is 0 with nothing spent", () => {
    expect(spendPercent(0, 100000)).toBe(0)
  })

  it("hits the warning line exactly at 80%", () => {
    expect(spendPercent(80000, 100000)).toBe(80)
  })

  it("floors to a whole percent", () => {
    expect(spendPercent(81000, 100000)).toBe(81)
    expect(spendPercent(81999, 100000)).toBe(81)
  })

  it("clamps overspend to 100", () => {
    expect(spendPercent(150000, 100000)).toBe(100)
  })

  it("is 0 when there is no limit", () => {
    expect(spendPercent(5000, 0)).toBe(0)
  })
})

describe("parseIssueCardInput", () => {
  const valid = {
    nickname: "Ads budget",
    merchantId: "mch_01",
    spendLimit: 25000,
    currency: "USD",
    category: "advertising",
  }

  const rejects = (body: unknown) => {
    const result = parseIssueCardInput(body)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).not.toBe("")
  }

  it("rejects a body that is not an object", () => {
    rejects(null)
    rejects("card")
    rejects([valid])
  })

  it("rejects a missing merchant", () => {
    const { merchantId: _omitted, ...rest } = valid
    const result = parseIssueCardInput(rest)
    expect(result).toEqual({ ok: false, error: "Choose a merchant." })
  })

  it("rejects an unknown merchant", () => {
    rejects({ ...valid, merchantId: "mch_999" })
  })

  it("rejects limits that are not a positive whole number of minor units", () => {
    rejects({ ...valid, spendLimit: 0 })
    rejects({ ...valid, spendLimit: -1 })
    rejects({ ...valid, spendLimit: MAX_SPEND_LIMIT + 1 })
    rejects({ ...valid, spendLimit: 250.5 })
    rejects({ ...valid, spendLimit: "250.00" })
    rejects({ ...valid, spendLimit: Number.NaN })
  })

  it("rejects a currency outside the allowlist", () => {
    rejects({ ...valid, currency: "JPY" })
  })

  it("rejects an unknown category", () => {
    rejects({ ...valid, category: "groceries" })
  })

  it("rejects a blank or overlong nickname", () => {
    rejects({ ...valid, nickname: "   " })
    rejects({ ...valid, nickname: "x".repeat(61) })
  })

  it("accepts the maximum limit and trims the nickname", () => {
    const result = parseIssueCardInput({
      ...valid,
      nickname: "  Ads budget  ",
      spendLimit: MAX_SPEND_LIMIT,
    })
    expect(result).toEqual({
      ok: true,
      value: { ...valid, nickname: "Ads budget", spendLimit: 5_000_000 },
    })
  })
})

describe("hardening found in review", () => {
  const valid = {
    nickname: "Ad spend",
    merchantId: "mch_01",
    spendLimit: 25000,
    currency: "USD",
    category: "advertising",
  }

  it("rejects a nickname with no visible characters", () => {
    expect(parseIssueCardInput({ ...valid, nickname: "​" }).ok).toBe(false)
    expect(parseIssueCardInput({ ...valid, nickname: "​‍" }).ok).toBe(false)
  })

  it("rejects control and bidi-override characters inside a nickname", () => {
    expect(parseIssueCardInput({ ...valid, nickname: "Ads\nline two" }).ok).toBe(false)
    expect(parseIssueCardInput({ ...valid, nickname: "‮evil" }).ok).toBe(false)
  })

  it("still accepts accented and non-Latin nicknames", () => {
    expect(parseIssueCardInput({ ...valid, nickname: "Bürobedarf für Köln" }).ok).toBe(true)
    expect(parseIssueCardInput({ ...valid, nickname: "広告費" }).ok).toBe(true)
  })

  it("treats inherited object keys as forbidden actions", () => {
    expect(nextStatus("cancelled", "constructor" as CardAction)).toBeNull()
    expect(nextStatus("active", "toString" as CardAction)).toBeNull()
  })
})

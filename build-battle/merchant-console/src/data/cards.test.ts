import { describe, expect, it } from "vitest"
import { IssueCardInput, isValidLuhn } from "@/lib/cards"
import { applyCardAction, cardById, issueCard, listCards } from "./cards"

/**
 * Issuing and status changes against the in-memory store. The cases here are
 * the ones that put a wrong card in front of ops: a retry that changes the
 * details, a number that outlives its one response, a cancelled card revived.
 */

const input: IssueCardInput = {
  nickname: "Contractor tools",
  merchantId: "mch_01",
  spendLimit: 2500000,
  currency: "USD",
  category: "contractors",
}

describe("issueCard", () => {
  it("returns the number once and stores only the last four and a reference", () => {
    const result = issueCard(input)
    if (result.kind !== "issued") throw new Error("expected a new card")

    expect(result.number.startsWith("4242")).toBe(true)
    expect(isValidLuhn(result.number)).toBe(true)
    expect(result.card.last4).toBe(result.number.slice(-4))
    expect(JSON.stringify(cardById(result.card.id))).not.toContain(result.number)
    expect(JSON.stringify(listCards())).not.toContain(result.number)
  })

  it("replays the same request without a number or a second card", () => {
    const first = issueCard(input, "key-replay")
    const count = listCards().length
    const second = issueCard(input, "key-replay")

    expect(second.kind).toBe("replayed")
    expect(second.card.id).toBe(first.card.id)
    expect("number" in second).toBe(false)
    expect(listCards()).toHaveLength(count)
  })

  it("refuses a reused key whose details changed, and creates nothing", () => {
    const first = issueCard(input, "key-conflict")
    const count = listCards().length
    const corrected = issueCard({ ...input, spendLimit: 25000 }, "key-conflict")

    expect(corrected.kind).toBe("conflict")
    expect(corrected.card.id).toBe(first.card.id)
    expect(corrected.card.spendLimit).toBe(2500000)
    expect("number" in corrected).toBe(false)
    expect(listCards()).toHaveLength(count)
  })
})

describe("applyCardAction", () => {
  it("records each change in the card's history", () => {
    const { card } = issueCard(input)
    applyCardAction(card.id, "freeze")
    applyCardAction(card.id, "unfreeze")

    expect(cardById(card.id)?.events.map((event) => event.type)).toEqual([
      "issued",
      "frozen",
      "unfrozen",
    ])
  })

  it("keeps a cancelled card cancelled", () => {
    const { card } = issueCard(input)
    expect(applyCardAction(card.id, "cancel").ok).toBe(true)

    const revived = applyCardAction(card.id, "unfreeze")
    expect(revived).toMatchObject({ ok: false, status: 409 })
    expect(cardById(card.id)?.status).toBe("cancelled")
  })

  it("reports an unknown card as not found", () => {
    expect(applyCardAction("card_nope", "freeze")).toMatchObject({
      ok: false,
      status: 404,
    })
  })
})

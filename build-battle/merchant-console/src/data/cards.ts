import {
  EVENT_FOR,
  generateCardNumber,
  IssueCardInput,
  nextStatus,
} from "@/lib/cards"
import { store } from "./store"
import { Card, CardAction } from "./types"

/**
 * Store access for virtual cards. The full number never reaches the store:
 * `issueCard` hands it back once, for the creation response, and keeps only
 * `last4` and an opaque `numberRef`.
 *
 * `store.ts` calls `seedCards` while this module may still be loading, so it
 * must not depend on anything defined at the top level of this file.
 */

export function seedCards(): Card[] {
  return [
    {
      id: "card_seed01",
      nickname: "Ad spend Q3",
      merchantId: "mch_01",
      category: "advertising",
      currency: "USD",
      spendLimit: 500000,
      spent: 431250,
      last4: "1881",
      numberRef: "cnr_seed01",
      status: "active",
      createdAt: "2026-08-04T14:20:00.000Z",
      events: [{ type: "issued", at: "2026-08-04T14:20:00.000Z" }],
    },
    {
      id: "card_seed02",
      nickname: "Design tools",
      merchantId: "mch_04",
      category: "software",
      currency: "GBP",
      spendLimit: 250000,
      spent: 18400,
      last4: "0937",
      numberRef: "cnr_seed02",
      status: "active",
      createdAt: "2026-08-12T09:05:00.000Z",
      events: [{ type: "issued", at: "2026-08-12T09:05:00.000Z" }],
    },
    {
      id: "card_seed03",
      nickname: "Freelance photography",
      merchantId: "mch_05",
      category: "contractors",
      currency: "EUR",
      spendLimit: 1000000,
      spent: 120000,
      last4: "5520",
      numberRef: "cnr_seed03",
      status: "frozen",
      createdAt: "2026-08-21T16:45:00.000Z",
      events: [
        { type: "issued", at: "2026-08-21T16:45:00.000Z" },
        { type: "frozen", at: "2026-08-28T10:30:00.000Z" },
      ],
    },
  ]
}

export function listCards(): Card[] {
  return [...store.cards].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export function cardById(id: string): Card | null {
  return store.cards.find((card) => card.id === id) ?? null
}

/**
 * Issues a card, or returns the one already issued for `idempotencyKey`.
 * `number` is set only on a first issue and must go nowhere but the response.
 */
export function issueCard(
  input: IssueCardInput,
  idempotencyKey?: string,
): { card: Card; number?: string; replayed: boolean } {
  if (idempotencyKey) {
    const existingId = store.cardIssueKeys.get(idempotencyKey)
    const existing = existingId ? cardById(existingId) : null
    if (existing) return { card: existing, replayed: true }
  }

  const number = generateCardNumber()
  const at = new Date().toISOString()
  const card: Card = {
    id: "card_" + crypto.randomUUID().replace(/-/g, "").slice(0, 12),
    nickname: input.nickname,
    merchantId: input.merchantId,
    category: input.category,
    currency: input.currency,
    spendLimit: input.spendLimit,
    spent: 0,
    last4: number.slice(-4),
    numberRef: "cnr_" + crypto.randomUUID(),
    status: "active",
    createdAt: at,
    events: [{ type: "issued", at }],
  }

  store.cards.push(card)
  if (idempotencyKey) store.cardIssueKeys.set(idempotencyKey, card.id)
  return { card, number, replayed: false }
}

export function applyCardAction(
  id: string,
  action: CardAction,
):
  | { ok: true; card: Card }
  | { ok: false; status: 404 | 409; error: string } {
  const card = cardById(id)
  if (!card) return { ok: false, status: 404, error: "Card not found." }

  const status = nextStatus(card.status, action)
  if (!status) {
    const article = card.status === "active" ? "An" : "A"
    return {
      ok: false,
      status: 409,
      error: `${article} ${card.status} card cannot be ${EVENT_FOR[action]}.`,
    }
  }

  card.status = status
  card.events.push({ type: EVENT_FOR[action], at: new Date().toISOString() })
  return { ok: true, card }
}

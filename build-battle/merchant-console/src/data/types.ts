export type Currency = "USD" | "EUR" | "GBP"

export type PaymentStatus =
  | "authorized"
  | "captured"
  | "refunded"
  | "failed"
  | "disputed"

export type DisputeStatus = "needs_response" | "under_review" | "won" | "lost"

export type PayoutStatus = "paid" | "in_transit" | "pending"

export interface Merchant {
  id: string
  name: string
  country: string
  /** IANA timezone. Display converts to this; storage never does. */
  timezone: string
  currency: Currency
  riskTier: "low" | "standard" | "elevated"
}

export interface Payment {
  id: string
  merchantId: string
  /** Integer minor units. Never a float. */
  amount: number
  currency: Currency
  status: PaymentStatus
  method: "card" | "wallet" | "bank_transfer"
  cardBrand: "visa" | "mastercard" | "amex" | null
  last4: string | null
  /** ISO 8601, always UTC. */
  createdAt: string
  description: string
}

export interface Refund {
  id: string
  paymentId: string
  amount: number
  currency: Currency
  reason: "requested_by_customer" | "duplicate" | "fraudulent"
  createdAt: string
}

export interface Dispute {
  id: string
  paymentId: string
  merchantId: string
  amount: number
  currency: Currency
  reasonCode: string
  status: DisputeStatus
  openedAt: string
  /** Evidence deadline, UTC. */
  evidenceDueAt: string
}

export interface Payout {
  id: string
  merchantId: string
  periodStart: string
  periodEnd: string
  gross: number
  fees: number
  net: number
  currency: Currency
  status: PayoutStatus
  paymentIds: string[]
}

export interface PaymentFilters {
  status?: PaymentStatus | "all"
  merchantId?: string
  search?: string
  from?: string
  to?: string
  page?: number
  pageSize?: number
  sort?: "createdAt" | "amount"
  direction?: "asc" | "desc"
}

export type CardStatus = "active" | "frozen" | "cancelled"

/** What ops can do to a card. Which ones apply depends on its status. */
export type CardAction = "freeze" | "unfreeze" | "cancel"

/** The kind of spend a card is locked to, chosen at issue. */
export type CardCategory = "software" | "advertising" | "contractors" | "travel"

export interface CardEvent {
  type: "issued" | "frozen" | "unfrozen" | "cancelled"
  /** ISO 8601, always UTC. */
  at: string
}

/**
 * A virtual card as stored. The full number is never on this record: it
 * exists once, in the creation response, and only `last4` and an opaque
 * `numberRef` survive.
 */
export interface Card {
  id: string
  nickname: string
  merchantId: string
  category: CardCategory
  currency: Currency
  /** Integer minor units. */
  spendLimit: number
  /** Integer minor units, same currency as the limit. */
  spent: number
  last4: string
  numberRef: string
  status: CardStatus
  /** ISO 8601, always UTC. */
  createdAt: string
  /** Every status change, oldest first, so ops can see what happened when. */
  events: CardEvent[]
}

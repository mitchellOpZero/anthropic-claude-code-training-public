import { merchantById } from "@/data/merchants"
import {
  CardAction,
  CardCategory,
  CardEvent,
  CardStatus,
  Currency,
} from "@/data/types"

/**
 * Pure card logic: number generation, the status machine, and input parsing.
 * No framework imports, so route handlers and client components share it.
 */

/** The public test BIN, so no generated number can be a real card. */
export const CARD_BIN = "4242"

/** Highest spend limit ops may set, in integer minor units: 50,000.00. */
export const MAX_SPEND_LIMIT = 5_000_000

/** Past this share of the limit, spend is shown as a warning. */
export const SPEND_WARNING_PERCENT = 80

export const CARD_CURRENCIES: readonly Currency[] = ["USD", "EUR", "GBP"] as const

export const CARD_CATEGORIES: readonly CardCategory[] = [
  "software",
  "advertising",
  "contractors",
  "travel",
] as const

export const CATEGORY_LABELS: Record<CardCategory, string> = {
  software: "Software",
  advertising: "Advertising",
  contractors: "Contractors",
  travel: "Travel",
}

export const NICKNAME_MAX = 60
const CARD_LENGTH = 16

/** The digit that makes `partial` + digit pass the Luhn check. */
export function luhnCheckDigit(partial: string): string {
  let sum = 0
  for (let i = 0; i < partial.length; i++) {
    let digit = Number(partial[partial.length - 1 - i])
    // The check digit will sit to the right, so the rightmost partial digit is doubled.
    if (i % 2 === 0) {
      digit *= 2
      if (digit > 9) digit -= 9
    }
    sum += digit
  }
  return String((10 - (sum % 10)) % 10)
}

export function isValidLuhn(number: string): boolean {
  if (!/^\d{2,}$/.test(number)) return false
  return luhnCheckDigit(number.slice(0, -1)) === number.slice(-1)
}

/** A uniform digit 0–9 from the platform CSPRNG. */
function cryptoDigit(): number {
  const buffer = new Uint8Array(1)
  // Bytes 250–255 are redrawn so every digit is equally likely.
  do {
    crypto.getRandomValues(buffer)
  } while (buffer[0] >= 250)
  return buffer[0] % 10
}

/** A 16-digit test card number: the 4242 BIN, random body, Luhn check digit. */
export function generateCardNumber(
  randomDigit: () => number = cryptoDigit,
): string {
  let partial = CARD_BIN
  while (partial.length < CARD_LENGTH - 1) {
    partial += String(randomDigit())
  }
  return partial + luhnCheckDigit(partial)
}

/** Allowed status changes. A missing entry is a forbidden action. */
export const TRANSITIONS: Record<
  CardStatus,
  Partial<Record<CardAction, CardStatus>>
> = {
  active: { freeze: "frozen", cancel: "cancelled" },
  frozen: { unfreeze: "active", cancel: "cancelled" },
  cancelled: {},
}

export function nextStatus(
  status: CardStatus,
  action: CardAction,
): CardStatus | null {
  // Own properties only, so an inherited key like "constructor" is not an action.
  return Object.hasOwn(TRANSITIONS[status], action)
    ? (TRANSITIONS[status][action] ?? null)
    : null
}

export function availableActions(status: CardStatus): CardAction[] {
  return Object.keys(TRANSITIONS[status]) as CardAction[]
}

const CARD_ACTIONS: readonly CardAction[] = ["freeze", "unfreeze", "cancel"]

export function isCardAction(value: unknown): value is CardAction {
  return CARD_ACTIONS.includes(value as CardAction)
}

export const EVENT_FOR: Record<CardAction, CardEvent["type"]> = {
  freeze: "frozen",
  unfreeze: "unfrozen",
  cancel: "cancelled",
}

export function maskLast4(last4: string): string {
  return `•••• ${last4}`
}

/** Share of the limit spent, as a whole percent from 0 to 100. */
export function spendPercent(spent: number, limit: number): number {
  if (limit <= 0) return 0
  const percent = Math.floor((spent * 100) / limit)
  return Math.min(100, Math.max(0, percent))
}

export interface IssueCardInput {
  nickname: string
  merchantId: string
  /** Integer minor units. */
  spendLimit: number
  currency: Currency
  category: CardCategory
}

type ParseResult =
  | { ok: true; value: IssueCardInput }
  | { ok: false; error: string }

function fail(error: string): ParseResult {
  return { ok: false, error }
}

/** Validate an untrusted issue-card body against the allowlists. */
export function parseIssueCardInput(body: unknown): ParseResult {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return fail("Request body must be a JSON object.")
  }
  const input = body as Record<string, unknown>

  if (typeof input.nickname !== "string") {
    return fail("Enter a nickname.")
  }
  const nickname = input.nickname.trim()
  // Control and invisible formatting characters (zero-width space, bidi
  // overrides, newlines) would leave a row with no readable, clickable name.
  if (/[\p{Cc}\p{Cf}]/u.test(nickname)) {
    return fail("Nickname can only contain visible characters.")
  }
  if (nickname.length < 1 || nickname.length > NICKNAME_MAX) {
    return fail(`Nickname must be 1 to ${NICKNAME_MAX} characters.`)
  }

  const { merchantId } = input
  if (typeof merchantId !== "string" || merchantId === "") {
    return fail("Choose a merchant.")
  }
  if (!merchantById(merchantId)) {
    return fail("That merchant does not exist.")
  }

  const { spendLimit } = input
  if (
    typeof spendLimit !== "number" ||
    !Number.isSafeInteger(spendLimit) ||
    spendLimit <= 0 ||
    spendLimit > MAX_SPEND_LIMIT
  ) {
    return fail(
      `Spend limit must be a whole number of minor units from 1 to ${MAX_SPEND_LIMIT}.`,
    )
  }

  const { currency } = input
  if (!CARD_CURRENCIES.includes(currency as Currency)) {
    return fail(`Currency must be one of ${CARD_CURRENCIES.join(", ")}.`)
  }

  const { category } = input
  if (!CARD_CATEGORIES.includes(category as CardCategory)) {
    return fail(`Category must be one of ${CARD_CATEGORIES.join(", ")}.`)
  }

  return {
    ok: true,
    value: {
      nickname,
      merchantId,
      spendLimit,
      currency: currency as Currency,
      category: category as CardCategory,
    },
  }
}

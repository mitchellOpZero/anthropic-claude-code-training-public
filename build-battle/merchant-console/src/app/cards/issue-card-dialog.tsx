"use client"

import { Button } from "@/components/Button"
import {
  Drawer,
  DrawerBody,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/Drawer"
import { Input } from "@/components/Input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/Select"
import { Card, CardCategory, Currency } from "@/data/types"
import {
  CARD_CATEGORIES,
  CARD_CURRENCIES,
  CATEGORY_LABELS,
  MAX_SPEND_LIMIT,
  NICKNAME_MAX,
  maskLast4,
} from "@/lib/cards"
import { formatMoney, parseAmountToMinorUnits } from "@/lib/money"
import { Plus } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useRef, useState } from "react"

type MerchantOption = { id: string; name: string; currency: Currency }

type Result =
  | { kind: "issued"; card: Card; number: string }
  | { kind: "replayed"; card: Card }
  | { kind: "conflict"; card: Card }

type Draft = {
  nickname: string
  merchantId: string
  limit: string
  currency: Currency | ""
  category: CardCategory | ""
}

/** Matches the server, which rejects longer nicknames. */

const EMPTY_DRAFT: Draft = {
  nickname: "",
  merchantId: "",
  limit: "",
  currency: "",
  category: "",
}

const labelClass = "text-sm font-medium text-gray-900 dark:text-gray-50"
const errorClass = "mt-1 text-sm text-red-600 dark:text-red-500"

function groupInFours(number: string) {
  return number.replace(/(\d{4})(?=\d)/g, "$1 ")
}

function validate(draft: Draft, spendLimit: number | null) {
  const errors: Partial<Record<keyof Draft, string>> = {}
  if (!draft.nickname.trim()) errors.nickname = "Give the card a nickname."
  if (!draft.merchantId) errors.merchantId = "Choose a merchant."
  if (!draft.currency) errors.currency = "Choose a currency."
  if (!draft.category) errors.category = "Choose a category."
  if (spendLimit === null) {
    errors.limit =
      "Enter the limit with a point for decimals, for example 250.00 or 1,250.00."
  } else if (spendLimit <= 0) {
    errors.limit = "The spend limit must be more than zero."
  } else if (spendLimit > MAX_SPEND_LIMIT) {
    errors.limit = `The spend limit can be at most ${formatMoney(
      MAX_SPEND_LIMIT,
      draft.currency || "USD",
    )}.`
  }
  return errors
}

/** What already exists, stated in full, so a wrong limit cannot hide. */
function ExistingCard({
  card,
  merchants,
}: {
  card: Card
  merchants: MerchantOption[]
}) {
  const merchant = merchants.find((m) => m.id === card.merchantId)
  return (
    <dl className="rounded-md bg-gray-50 p-3 text-sm dark:bg-gray-900">
      <div className="flex justify-between gap-4">
        <dt className="text-gray-500">Card</dt>
        <dd className="text-gray-900 dark:text-gray-50">
          {card.nickname} · {maskLast4(card.last4)}
        </dd>
      </div>
      <div className="mt-1 flex justify-between gap-4">
        <dt className="text-gray-500">Merchant</dt>
        <dd className="text-gray-900 dark:text-gray-50">
          {merchant?.name ?? card.merchantId}
        </dd>
      </div>
      <div className="mt-1 flex justify-between gap-4">
        <dt className="text-gray-500">Spend limit</dt>
        <dd className="font-medium tabular-nums text-gray-900 dark:text-gray-50">
          {formatMoney(card.spendLimit, card.currency)} {card.currency}
        </dd>
      </div>
    </dl>
  )
}

export function IssueCardDialog({
  merchants,
}: {
  merchants: MerchantOption[]
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT)
  const [attempted, setAttempted] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [requestError, setRequestError] = useState<string | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">(
    "idle",
  )
  const [closeWarning, setCloseWarning] = useState(false)
  const idempotencyKey = useRef<string | null>(null)
  const copyButton = useRef<HTMLButtonElement>(null)

  const merchant = merchants.find((m) => m.id === draft.merchantId)
  const spendLimit = parseAmountToMinorUnits(draft.limit)
  const errors = validate(draft, spendLimit)
  const shown = attempted ? errors : {}

  useEffect(() => {
    if (result?.kind === "issued") copyButton.current?.focus()
  }, [result])

  const update = (changes: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...changes }))
    setRequestError(null)
  }

  const reset = () => {
    setDraft(EMPTY_DRAFT)
    setAttempted(false)
    setRequestError(null)
    setResult(null)
    setCopyState("idle")
    setCloseWarning(false)
    idempotencyKey.current = null
  }

  const finish = () => {
    setOpen(false)
    reset()
    router.refresh()
  }

  const handleOpenChange = (next: boolean) => {
    if (next) return setOpen(true)
    // Escape, the backdrop and the close button all land here. While the
    // number is on screen and has not been copied, the first one only warns,
    // because closing destroys the only copy.
    if (result?.kind === "issued" && copyState !== "copied" && !closeWarning) {
      setCloseWarning(true)
      return
    }
    if (result) return finish()
    setOpen(false)
  }

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submitting) return
    setAttempted(true)
    setRequestError(null)
    if (Object.keys(errors).length > 0 || spendLimit === null) return

    idempotencyKey.current ??= crypto.randomUUID()
    setSubmitting(true)
    try {
      const response = await fetch("/api/cards", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey.current,
        },
        body: JSON.stringify({
          nickname: draft.nickname.trim(),
          merchantId: draft.merchantId,
          spendLimit,
          currency: draft.currency,
          category: draft.category,
        }),
      })
      const body = await response.json().catch(() => null)
      if (response.status === 201 && typeof body?.number === "string") {
        setResult({ kind: "issued", card: body.card, number: body.number })
      } else if (response.ok && body?.replayed) {
        setResult({ kind: "replayed", card: body.card })
      } else if (response.status === 409 && body?.card) {
        setResult({ kind: "conflict", card: body.card })
      } else {
        setRequestError(
          typeof body?.error === "string"
            ? body.error
            : "The card could not be issued. Try again in a moment.",
        )
      }
    } catch {
      setRequestError(
        "Could not reach the server, so it is unclear whether the card was issued. Submit again: it will not create a second card, and you will be told if the first attempt already went through.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  const copyNumber = async (number: string) => {
    try {
      await navigator.clipboard.writeText(number)
      setCopyState("copied")
    } catch {
      setCopyState("failed")
    }
  }

  return (
    <Drawer open={open} onOpenChange={handleOpenChange}>
      <DrawerTrigger asChild>
        <Button className="w-full gap-2 py-1.5 sm:w-fit">
          <Plus className="-ml-0.5 size-4 shrink-0" aria-hidden="true" />
          Issue card
        </Button>
      </DrawerTrigger>
      <DrawerContent>
        {result?.kind === "issued" ? (
          <>
            <DrawerHeader>
              <DrawerTitle>Card issued</DrawerTitle>
              <DrawerDescription>
                {result.card.nickname} is active with a limit of{" "}
                {formatMoney(result.card.spendLimit, result.card.currency)}{" "}
                {result.card.currency}.
              </DrawerDescription>
            </DrawerHeader>
            <DrawerBody className="space-y-4">
              <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-400/10 dark:text-amber-300">
                This is the only time the full card number is shown. Copy it
                now: once you close this panel it cannot be retrieved, only the
                last four digits.
              </div>
              <div>
                <p id="issued-number-label" className={labelClass}>
                  Card number
                </p>
                <p
                  aria-labelledby="issued-number-label"
                  className="mt-1 select-all font-mono text-xl tracking-wider text-gray-900 dark:text-gray-50"
                >
                  {groupInFours(result.number)}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <Button
                  ref={copyButton}
                  variant="secondary"
                  className="py-1.5"
                  onClick={() => copyNumber(result.number)}
                >
                  {copyState === "copied" ? "Copied" : "Copy number"}
                </Button>
                <span role="status" className="text-sm text-gray-500">
                  {copyState === "copied" && "Copied to the clipboard."}
                  {copyState === "failed" &&
                    "Copy failed. Select the number and copy it by hand."}
                </span>
              </div>
              {closeWarning && (
                <p
                  role="alert"
                  className="text-sm text-red-600 dark:text-red-500"
                >
                  The number has not been copied and cannot be shown again.
                  Copy it, or close again to leave without it.
                </p>
              )}
            </DrawerBody>
            <DrawerFooter>
              <Button className="w-full sm:w-fit" onClick={finish}>
                Done
              </Button>
            </DrawerFooter>
          </>
        ) : result?.kind === "conflict" ? (
          <>
            <DrawerHeader>
              <DrawerTitle>A card was already issued</DrawerTitle>
              <DrawerDescription>
                An earlier attempt from this form went through with different
                details, so your changes were not applied and no second card
                was created.
              </DrawerDescription>
            </DrawerHeader>
            <DrawerBody className="space-y-4">
              <ExistingCard card={result.card} merchants={merchants} />
              <p className="text-sm text-gray-700 dark:text-gray-300">
                If these details are wrong, open the card and cancel it, then
                issue a new one. The full number of this card was never shown
                and cannot be retrieved.
              </p>
              <Link
                href={`/cards/${result.card.id}`}
                onClick={finish}
                className="text-sm font-medium text-blue-600 hover:underline dark:text-blue-500"
              >
                Open {result.card.nickname}
              </Link>
            </DrawerBody>
            <DrawerFooter>
              <Button className="w-full sm:w-fit" onClick={finish}>
                Done
              </Button>
            </DrawerFooter>
          </>
        ) : result?.kind === "replayed" ? (
          <>
            <DrawerHeader>
              <DrawerTitle>This card was already issued</DrawerTitle>
              <DrawerDescription>
                The earlier request went through, so no second card was created.
                For security the full number is not shown again.
              </DrawerDescription>
            </DrawerHeader>
            <DrawerBody className="space-y-4">
              <ExistingCard card={result.card} merchants={merchants} />
              <Link
                href={`/cards/${result.card.id}`}
                onClick={finish}
                className="text-sm font-medium text-blue-600 hover:underline dark:text-blue-500"
              >
                Open {result.card.nickname}
              </Link>
            </DrawerBody>
            <DrawerFooter>
              <DrawerClose asChild>
                <Button className="w-full sm:w-fit">Done</Button>
              </DrawerClose>
            </DrawerFooter>
          </>
        ) : (
          <form noValidate onSubmit={submit} className="flex flex-1 flex-col">
            <DrawerHeader>
              <DrawerTitle>Issue a virtual card</DrawerTitle>
              <DrawerDescription>
                Single-merchant, with a spend limit from the moment it exists.
              </DrawerDescription>
            </DrawerHeader>
            <DrawerBody className="space-y-5">
              <div>
                <label htmlFor="card-nickname" className={labelClass}>
                  Nickname
                </label>
                <Input
                  id="card-nickname"
                  className="mt-1"
                  required
                  maxLength={NICKNAME_MAX}
                  placeholder="Ad spend Q3"
                  value={draft.nickname}
                  onChange={(event) => update({ nickname: event.target.value })}
                  hasError={Boolean(shown.nickname)}
                  aria-invalid={Boolean(shown.nickname)}
                  aria-describedby={
                    shown.nickname ? "card-nickname-error" : undefined
                  }
                />
                {shown.nickname && (
                  <p id="card-nickname-error" className={errorClass}>
                    {shown.nickname}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="card-merchant" className={labelClass}>
                  Merchant
                </label>
                <Select
                  value={draft.merchantId}
                  onValueChange={(merchantId) => {
                    const chosen = merchants.find((m) => m.id === merchantId)
                    update({ merchantId, currency: chosen?.currency ?? "" })
                  }}
                >
                  <SelectTrigger
                    id="card-merchant"
                    className="mt-1"
                    hasError={Boolean(shown.merchantId)}
                    aria-invalid={Boolean(shown.merchantId)}
                    aria-describedby={
                      shown.merchantId ? "card-merchant-error" : undefined
                    }
                  >
                    <SelectValue placeholder="Choose a merchant" />
                  </SelectTrigger>
                  <SelectContent>
                    {merchants.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {shown.merchantId && (
                  <p id="card-merchant-error" className={errorClass}>
                    {shown.merchantId}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="card-limit" className={labelClass}>
                    Spend limit
                  </label>
                  <Input
                    id="card-limit"
                    className="mt-1"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="250.00"
                    value={draft.limit}
                    onChange={(event) => update({ limit: event.target.value })}
                    hasError={Boolean(shown.limit)}
                    aria-invalid={Boolean(shown.limit)}
                    aria-describedby={
                      shown.limit ? "card-limit-error" : undefined
                    }
                  />
                  {shown.limit && (
                    <p id="card-limit-error" className={errorClass}>
                      {shown.limit}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="card-currency" className={labelClass}>
                    Currency
                  </label>
                  <Select
                    value={draft.currency}
                    onValueChange={(currency) =>
                      update({ currency: currency as Currency })
                    }
                  >
                    <SelectTrigger
                      id="card-currency"
                      className="mt-1"
                      hasError={Boolean(shown.currency)}
                      aria-invalid={Boolean(shown.currency)}
                      aria-describedby={
                        shown.currency ? "card-currency-error" : undefined
                      }
                    >
                      <SelectValue placeholder="Currency" />
                    </SelectTrigger>
                    <SelectContent>
                      {CARD_CURRENCIES.map((currency) => (
                        <SelectItem key={currency} value={currency}>
                          {currency}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {shown.currency && (
                    <p id="card-currency-error" className={errorClass}>
                      {shown.currency}
                    </p>
                  )}
                </div>
              </div>

              {merchant &&
                draft.currency &&
                draft.currency !== merchant.currency && (
                  <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-400/10 dark:text-amber-300">
                    {merchant.name} settles in {merchant.currency}. This card
                    will be limited in {draft.currency}.
                  </p>
                )}

              <div>
                <label htmlFor="card-category" className={labelClass}>
                  Category
                </label>
                <Select
                  value={draft.category}
                  onValueChange={(category) =>
                    update({ category: category as CardCategory })
                  }
                >
                  <SelectTrigger
                    id="card-category"
                    className="mt-1"
                    hasError={Boolean(shown.category)}
                    aria-invalid={Boolean(shown.category)}
                    aria-describedby={
                      shown.category ? "card-category-error" : undefined
                    }
                  >
                    <SelectValue placeholder="Choose what it can be spent on" />
                  </SelectTrigger>
                  <SelectContent>
                    {CARD_CATEGORIES.map((category) => (
                      <SelectItem key={category} value={category}>
                        {CATEGORY_LABELS[category]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {shown.category && (
                  <p id="card-category-error" className={errorClass}>
                    {shown.category}
                  </p>
                )}
              </div>

              <p
                aria-live="polite"
                className="rounded-md bg-gray-50 p-3 text-sm text-gray-900 dark:bg-gray-900 dark:text-gray-50"
              >
                {spendLimit !== null && spendLimit > 0 && draft.currency ? (
                  <>
                    Limit:{" "}
                    <span className="font-semibold tabular-nums">
                      {formatMoney(spendLimit, draft.currency)} {draft.currency}
                    </span>
                    {merchant && <> for {merchant.name}</>}
                  </>
                ) : (
                  <span className="text-gray-500">
                    Enter a limit and currency to see what will be issued.
                  </span>
                )}
              </p>

              {requestError && (
                <p
                  role="alert"
                  className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-400/10 dark:text-red-400"
                >
                  {requestError}
                </p>
              )}
            </DrawerBody>
            <DrawerFooter className="gap-2 sm:gap-0">
              <DrawerClose asChild>
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full sm:w-fit"
                >
                  Cancel
                </Button>
              </DrawerClose>
              <Button
                type="submit"
                className="w-full sm:w-fit"
                isLoading={submitting}
                loadingText="Issuing…"
              >
                Issue card
              </Button>
            </DrawerFooter>
          </form>
        )}
      </DrawerContent>
    </Drawer>
  )
}

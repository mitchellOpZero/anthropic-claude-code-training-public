"use client"

import { Button } from "@/components/Button"
import { CardAction, CardStatus } from "@/data/types"
import { availableActions } from "@/lib/cards"
import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"

const LABELS: Record<CardAction, string> = {
  freeze: "Freeze",
  unfreeze: "Unfreeze",
  cancel: "Cancel",
}

export function CardActions({
  id,
  nickname,
  status,
}: {
  id: string
  nickname: string
  status: CardStatus
}) {
  const router = useRouter()
  const [pending, setPending] = useState<CardAction | null>(null)
  const [confirmingCancel, setConfirmingCancel] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [refreshing, startRefresh] = useTransition()

  const actions = availableActions(status)
  const busy = pending !== null || refreshing

  const run = async (action: CardAction) => {
    setPending(action)
    setError(null)
    try {
      const response = await fetch(`/api/cards/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      })
      if (!response.ok) {
        const body = await response.json().catch(() => null)
        setError(
          typeof body?.error === "string"
            ? body.error
            : `Could not ${LABELS[action].toLowerCase()} this card. Try again.`,
        )
        // A refusal usually means the card changed elsewhere, so show its real state.
        setConfirmingCancel(false)
        startRefresh(() => router.refresh())
        return
      }
      setConfirmingCancel(false)
      startRefresh(() => router.refresh())
    } catch {
      setError(
        "Could not reach the server. Check your connection and try again.",
      )
    } finally {
      setPending(null)
    }
  }

  if (actions.length === 0) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-gray-500">No actions</span>
        {error && (
          <span role="alert" className="text-sm text-red-600 dark:text-red-500">
            {error}
          </span>
        )}
      </div>
    )
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {confirmingCancel ? (
        <>
          <span className="text-sm text-gray-900 dark:text-gray-50">
            Cancel for good?
          </span>
          <Button
            variant="destructive"
            className="py-1"
            aria-label={`Confirm cancel ${nickname}`}
            isLoading={pending === "cancel"}
            loadingText="Cancelling…"
            disabled={busy}
            onClick={() => run("cancel")}
          >
            Confirm cancel
          </Button>
          <Button
            variant="secondary"
            className="py-1"
            aria-label={`Keep ${nickname}`}
            disabled={busy}
            onClick={() => setConfirmingCancel(false)}
          >
            Keep card
          </Button>
        </>
      ) : (
        actions.map((action) => (
          <Button
            key={action}
            variant={action === "cancel" ? "light" : "secondary"}
            className="py-1"
            aria-label={`${LABELS[action]} ${nickname}`}
            isLoading={pending === action}
            disabled={busy}
            onClick={() =>
              action === "cancel" ? setConfirmingCancel(true) : run(action)
            }
          >
            {LABELS[action]}
          </Button>
        ))
      )}
      {error && (
        <span role="alert" className="text-sm text-red-600 dark:text-red-500">
          {error}
        </span>
      )}
    </div>
  )
}

import { issueCard, listCards } from "@/data/cards"
import { parseIssueCardInput } from "@/lib/cards"
import { NextRequest, NextResponse } from "next/server"

const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{1,100}$/

export function GET() {
  return NextResponse.json({ cards: listCards() })
}

export async function POST(request: NextRequest) {
  const key = request.headers.get("idempotency-key")
  if (key !== null && !IDEMPOTENCY_KEY.test(key)) {
    return NextResponse.json(
      { error: "Idempotency-Key must be 1 to 100 letters, digits, - or _." },
      { status: 400 },
    )
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json(
      { error: "Send the card details as JSON." },
      { status: 400 },
    )
  }

  const parsed = parseIssueCardInput(body)
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 })
  }

  const result = issueCard(parsed.value, key ?? undefined)
  if (result.kind === "replayed") {
    return NextResponse.json({ card: result.card, replayed: true })
  }
  if (result.kind === "conflict") {
    return NextResponse.json(
      {
        error:
          "An earlier attempt from this form already issued a card with different details. No new card was created.",
        card: result.card,
      },
      { status: 409 },
    )
  }
  // The only response that carries the number must never be cached.
  return NextResponse.json(
    { card: result.card, number: result.number },
    { status: 201, headers: { "cache-control": "no-store" } },
  )
}

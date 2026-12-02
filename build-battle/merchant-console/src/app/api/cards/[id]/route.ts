import { applyCardAction, cardById } from "@/data/cards"
import { isCardAction } from "@/lib/cards"
import { NextRequest, NextResponse } from "next/server"

type Context = { params: Promise<{ id: string }> }

export async function GET(_request: NextRequest, { params }: Context) {
  const { id } = await params
  const card = cardById(id)
  if (!card) {
    return NextResponse.json({ error: "Card not found." }, { status: 404 })
  }
  return NextResponse.json({ card })
}

export async function PATCH(request: NextRequest, { params }: Context) {
  const { id } = await params

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json(
      { error: "Send the action as JSON." },
      { status: 400 },
    )
  }

  const action =
    typeof body === "object" && body !== null && "action" in body
      ? body.action
      : undefined
  if (!isCardAction(action)) {
    return NextResponse.json(
      { error: "Choose an action: freeze, unfreeze or cancel." },
      { status: 400 },
    )
  }

  const result = applyCardAction(id, action)
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status })
  }
  return NextResponse.json({ card: result.card })
}

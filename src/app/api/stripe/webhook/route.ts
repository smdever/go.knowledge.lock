import { NextResponse } from "next/server";
import { handleStripeWebhook } from "@/lib/app/billing";
import { AppError } from "@/lib/app/orgs";

export const runtime = "nodejs";

/** Stripe webhook endpoint: verifies `stripe-signature` against raw body and processes idempotently. */
export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get("stripe-signature");
  try {
    const result = await handleStripeWebhook(rawBody, signature);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof AppError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[knowledge-lock] stripe webhook", err);
    return NextResponse.json({ error: "Webhook processing failed." }, { status: 500 });
  }
}

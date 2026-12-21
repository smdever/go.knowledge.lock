import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { processTrialLifecycle, reportUnreportedUsageToStripe } from "@/lib/app/billing";
import { purgeDueOrganisations } from "@/lib/app/closure";
import { sendOnboardingReminders } from "@/lib/app/onboarding";

export const maxDuration = 300;

/**
 * Once a day (see vercel.json):
 *  - deletes organisations whose 30-day closing grace period is up
 *  - sends one getting-started reminder
 *  - sends Day 10 / Day 13 trial reminders and expires finished trials
 *  - flushes unreported metered AI credits to Stripe Billing Meters
 * Vercel sends CRON_SECRET as a bearer token; without it set, nothing runs.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const given = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  if (!secret || given.length !== expected.length || !timingSafeEqual(Buffer.from(given), Buffer.from(expected))) {
    return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  }
  const result: Record<string, unknown> = {};
  const jobs: readonly [string, () => Promise<unknown>][] = [
    ["deleted", () => purgeDueOrganisations()],
    ["reminded", () => sendOnboardingReminders()],
    ["trials", () => processTrialLifecycle()],
    ["stripeUsage", () => reportUnreportedUsageToStripe()],
  ];
  let anyFailed = false;
  for (const [name, job] of jobs) {
    try {
      result[name] = await job();
    } catch (err) {
      console.error(`[knowledge-lock] daily job ${name}`, err);
      result[name] = "failed";
      anyFailed = true;
    }
  }
  return NextResponse.json(result, { status: anyFailed ? 500 : 200 });
}

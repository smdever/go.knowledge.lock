import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { PublicShell } from "@/components/app/AppShell";
import { GetStartedForm } from "@/components/app/forms";
import { requestGetStartedAction, verifyEmailCodeAction } from "@/app/app/actions";
import { devAuthEnabled, getUser } from "@/lib/app/auth";
import { detectCurrencyFromHeaders, isCurrency, isPaidPlanId } from "@/lib/app/plans";
import { turnstileSiteKey } from "@/lib/app/turnstile";

export const metadata: Metadata = { title: "Start free trial | Knowledge Lock" };

export default async function GetStartedPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const currency = isCurrency(sp.currency) ? sp.currency : detectCurrencyFromHeaders(await headers());
  const plan = isPaidPlanId(sp.plan) ? sp.plan : undefined;

  if (await getUser()) {
    const params = new URLSearchParams({ currency });
    if (plan) params.set("plan", plan);
    redirect(`/app/new-org?${params.toString()}`);
  }

  return (
    <PublicShell>
      <GetStartedForm
        action={requestGetStartedAction}
        verifyCode={verifyEmailCodeAction}
        currency={currency}
        plan={plan}
        dev={devAuthEnabled()}
        turnstileKey={turnstileSiteKey()}
      />
    </PublicShell>
  );
}

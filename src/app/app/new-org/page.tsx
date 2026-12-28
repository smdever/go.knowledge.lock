import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { createSelfServeOrgAction } from "@/app/app/actions";
import { NewOrgForm } from "@/components/app/BillingControls";
import { getContext } from "@/lib/app/context";
import { detectCurrencyWithSource, isCurrency, isPaidPlanId } from "@/lib/app/plans";
import { isTrialEligible } from "@/lib/app/work-email";

export const metadata: Metadata = { title: "Create workspace | Knowledge Lock" };

export default async function NewOrgPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const ctx = await getContext("/app/new-org");
  const trialEligible = await isTrialEligible(ctx.user.email);
  const explicitCurrency = isCurrency(sp.currency) ? sp.currency : null;
  const detected = detectCurrencyWithSource(await headers());
  const defaultCurrency = explicitCurrency ?? detected.currency;
  const currencyPinned = Boolean(explicitCurrency || detected.fromGeo);
  const defaultPlan = isPaidPlanId(sp.plan) ? sp.plan : undefined;
  const forcePaid = sp.intent === "paid" || Boolean(defaultPlan);

  return (
    <div className="mx-auto max-w-lg">
      <p className="text-sm font-semibold text-accent">
        {trialEligible && !forcePaid ? "14-day free trial · No card required" : "New paid workspace"}
      </p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">Create your workspace</h1>
      <p className="mt-2 text-[15px] leading-relaxed text-ink/75">
        {trialEligible && !forcePaid ? (
          <>
            You&apos;re signed in as <strong>{ctx.user.email}</strong>. Your 14-day trial includes up to 5 team members,
            5 active records, and 45 AI credits.
          </>
        ) : (
          <>
            You&apos;re signed in as <strong>{ctx.user.email}</strong>.{" "}
            {!trialEligible
              ? "A free trial has already been used for this work domain — once you create this workspace, you'll choose a paid plan on the Billing page."
              : "Once you create this workspace, you'll choose your paid plan on the Billing page."}
          </>
        )}
      </p>

      <div className="mt-8">
        <NewOrgForm
          action={createSelfServeOrgAction}
          name={ctx.profile?.name}
          title={ctx.profile?.title}
          trialEligible={trialEligible}
          defaultCurrency={defaultCurrency}
          currencyPinned={currencyPinned}
          defaultPlan={defaultPlan}
          forcePaid={forcePaid}
        />
      </div>

      {ctx.memberships.length > 0 ? (
        <p className="mt-6 text-sm text-ink/70">
          <Link href="/app" className="font-semibold text-steel underline hover:text-ink">
            Back to {ctx.current?.orgName ?? "your workspace"}
          </Link>
        </p>
      ) : null}
    </div>
  );
}

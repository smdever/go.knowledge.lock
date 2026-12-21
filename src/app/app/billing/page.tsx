import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { openBillingPortalAction, startCheckoutAction, updateOverageCapAction } from "@/app/app/actions";
import { BillingPortalButton, OverageCapForm, PlanPicker } from "@/components/app/BillingControls";
import { stripeConfigured } from "@/lib/app/billing";
import { getContext } from "@/lib/app/context";
import { getOrgBilling, getOrgUsageSummary } from "@/lib/app/entitlements";
import { longDate } from "@/lib/app/orgs";
import { formatMoney, isCurrency, isPaidPlanId, PLANS, trialDaysLeft } from "@/lib/app/plans";

export const metadata: Metadata = { title: "Billing | Knowledge Lock" };

const ENTERPRISE_URL = `${(process.env.NEXT_PUBLIC_SITE_URL || "https://guidedorchestration.com").replace(/\/$/, "")}/?enquiry=enterprise#get-started`;

const STATUS_LABEL: Record<string, string> = {
  trialing: "Free trial",
  active: "Active",
  past_due: "Payment past due",
  canceled: "Inactive (read-only)",
  expired: "Trial ended (read-only)",
  complimentary: "Complimentary",
};

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const ctx = await getContext("/app/billing");
  if (!ctx.current) {
    return (
      <div className="max-w-xl">
        <h1 className="text-2xl font-semibold tracking-tight">Billing</h1>
        <p className="mt-3 text-[15px] text-ink/75">Create or join an organisation first.</p>
        <Link href="/app/new-org" className="mt-5 inline-flex rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover">
          Create your workspace
        </Link>
      </div>
    );
  }

  const org = await getOrgBilling(ctx.current.orgId);
  if (!org) return null;
  const usage = await getOrgUsageSummary(org);
  const spec = PLANS[org.plan];
  const owner = ctx.current.role === "owner";
  const daysLeft = org.billingStatus === "trialing" ? trialDaysLeft(org.trialEndsAt) : null;
  const hasActiveSubscription = Boolean(org.stripeSubscriptionId && (org.billingStatus === "active" || org.billingStatus === "past_due"));
  const pctIncluded = usage.includedCredits > 0 ? Math.min(100, Math.round((usage.usedCredits / usage.includedCredits) * 100)) : 0;
  const pctTotal = usage.totalAllowedCredits > 0 ? Math.min(100, Math.round((usage.usedCredits / usage.totalAllowedCredits) * 100)) : 0;
  const defaultCurrency = isCurrency(sp.currency) ? sp.currency : org.currency;
  const highlightedPlan = isPaidPlanId(sp.plan) ? sp.plan : undefined;

  return (
    <div className="max-w-4xl">
      <p className="text-sm font-semibold text-accent">{org.orgName}</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">Plan &amp; billing</h1>

      {sp.upgraded ? (
        <p role="status" className="mt-6 rounded-xl border border-good/50 bg-surface px-4 py-3 text-sm text-ink">
          <strong className="text-good">Thank you — checkout complete.</strong> Your plan updates automatically as soon as
          Stripe confirms the subscription (usually a few seconds).
        </p>
      ) : null}
      {sp.canceled ? (
        <p role="status" className="mt-6 rounded-xl border border-ink/15 bg-surface px-4 py-3 text-sm text-ink/80">
          Checkout was cancelled. Nothing was charged.
        </p>
      ) : null}
      {sp.setup ? (
        <p role="status" className="mt-6 rounded-xl border border-accent/40 bg-surface px-4 py-3 text-sm text-ink">
          Choose a plan below to activate <strong>{org.orgName}</strong>.
        </p>
      ) : null}

      {/* Current plan & AI credits */}
      <section className="mt-8 grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-ink/15 bg-surface p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">Current plan</p>
          <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-xl font-semibold">{spec.name}</h2>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                org.billingStatus === "active" || org.billingStatus === "complimentary"
                  ? "bg-good/15 text-good"
                  : org.billingStatus === "trialing"
                    ? "bg-accent/10 text-accent"
                    : "bg-bad/15 text-bad"
              }`}
            >
              {STATUS_LABEL[org.billingStatus] ?? org.billingStatus}
            </span>
          </div>
          {daysLeft !== null && org.trialEndsAt ? (
            <p className="mt-2 text-sm text-ink/75">
              {daysLeft === 0
                ? "Your trial ends today."
                : `${daysLeft} day${daysLeft === 1 ? "" : "s"} remaining (ends ${longDate(org.trialEndsAt)}).`}
            </p>
          ) : null}
          {org.currentPeriodEnd && org.billingStatus === "active" ? (
            <p className="mt-2 text-sm text-ink/75">Current billing cycle renews on {longDate(org.currentPeriodEnd)}.</p>
          ) : null}
          {owner && org.stripeCustomerId ? (
            <div className="mt-5">
              <BillingPortalButton action={openBillingPortalAction} />
            </div>
          ) : null}
        </div>

        <div className="rounded-2xl border border-ink/15 bg-surface p-5">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">
              AI credits {org.plan === "trial" ? "(14-day total)" : "(this cycle)"}
            </p>
            <p className="font-mono text-sm font-semibold">
              {usage.usedCredits.toLocaleString("en-GB")} / {usage.includedCredits.toLocaleString("en-GB")}
            </p>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-ink/10" aria-hidden="true">
            <div
              className={`h-full rounded-full ${usage.overageCredits > 0 ? "bg-warn" : "bg-accent"}`}
              style={{ width: `${usage.overageCredits > 0 ? pctTotal : pctIncluded}%` }}
            />
          </div>
          <p className="mt-3 text-sm text-ink/75">
            {usage.overageCredits > 0 ? (
              <>
                <strong className="text-warn">{usage.overageCredits.toLocaleString("en-GB")} overage credits</strong> used
                (safety cap: {usage.totalAllowedCredits.toLocaleString("en-GB")} total).
              </>
            ) : (
              <>
                {Math.max(0, usage.includedCredits - usage.usedCredits).toLocaleString("en-GB")} included credits left
                {usage.effectiveOverageCap > 0
                  ? ` (plus up to ${usage.effectiveOverageCap.toLocaleString("en-GB")} capped overage).`
                  : "."}
              </>
            )}
          </p>
          <p className="mt-2 text-xs text-muted">
            1 full 3-model AI review = 3 credits · Ask agent, drift check, suggest fix, Jira check or MCP/API check = 1 credit.
          </p>
        </div>
      </section>

      {/* Overage safety cap (owners on paid plans) */}
      {owner && spec.overagePer100 && usage.maxOverageCap > 0 ? (
        <section className="mt-8 rounded-2xl border border-ink/15 p-5">
          <h2 className="text-lg font-semibold">Monthly overage safety cap</h2>
          <div className="mt-2">
            <OverageCapForm
              action={updateOverageCapAction}
              currentCap={usage.effectiveOverageCap}
              includedCredits={usage.includedCredits}
              maxCap={usage.maxOverageCap}
              overagePer100Label={formatMoney(spec.overagePer100[org.currency], org.currency)}
            />
          </div>
        </section>
      ) : null}

      {/* Plan selection / upgrade */}
      {owner && org.plan !== "complimentary" && org.plan !== "enterprise" ? (
        <section className="mt-10">
          <h2 className="text-xl font-semibold tracking-tight">
            {hasActiveSubscription ? "Plans" : "Upgrade your plan"}
          </h2>
          {hasActiveSubscription ? (
            <p className="mt-1 text-sm text-ink/70">
              Use <strong>Manage payment method &amp; invoices</strong> above to switch plans, update cards or download VAT invoices.
            </p>
          ) : null}
          <div className="mt-4">
            <PlanPicker
              action={startCheckoutAction}
              currentPlan={org.plan}
              hasActiveSubscription={hasActiveSubscription}
              defaultCurrency={defaultCurrency}
              highlightedPlan={highlightedPlan}
              stripeReady={stripeConfigured()}
              enterpriseUrl={ENTERPRISE_URL}
            />
          </div>
        </section>
      ) : !owner ? (
        <p className="mt-8 text-sm text-ink/70">Only organisation owners can upgrade plans, set overage caps or open invoices.</p>
      ) : null}

      {/* Core trust invariant */}
      <div className="mt-10 flex items-start gap-3 rounded-2xl border border-ink/10 bg-surface p-4 text-sm text-ink/80">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-good" />
        <p>
          <strong>Your locked records always stay yours.</strong> Even if a trial expires or a subscription is cancelled,
          every locked record stays readable, cryptographically verifiable in your browser, and exportable from the Team page.
        </p>
      </div>
    </div>
  );
}

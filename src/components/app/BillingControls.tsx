"use client";

import { useActionState, useState, useSyncExternalStore } from "react";
import { ArrowUpRight, Check } from "lucide-react";
import type { FormState } from "@/app/app/actions";
import { inputClass, Result, Submit } from "./forms";
import {
  currencyFromTimeZone,
  formatMoney,
  PAID_PLANS,
  PLANS,
  type BillingStatus,
  type Currency,
  type PaidPlanId,
  type PlanId,
} from "@/lib/app/plans";

type Action = (prev: FormState, fd: FormData) => Promise<FormState>;

const noopSubscribe = () => () => {};

function readBrowserCurrency(fallback: Currency): Currency {
  try {
    return currencyFromTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone) ?? fallback;
  } catch {
    return fallback;
  }
}

export function NewOrgForm({
  action,
  name,
  title,
  trialEligible,
  defaultCurrency,
  currencyPinned = false,
  defaultPlan,
  forcePaid,
}: {
  action: Action;
  name?: string;
  title?: string;
  trialEligible: boolean;
  defaultCurrency: Currency;
  currencyPinned?: boolean;
  defaultPlan?: PaidPlanId;
  forcePaid?: boolean;
}) {
  const [state, formAction] = useActionState(action, {});
  const [picked, setPicked] = useState<Currency | null>(null);
  const tzCurrency = useSyncExternalStore(
    noopSubscribe,
    () => readBrowserCurrency(defaultCurrency),
    () => defaultCurrency
  );
  const currency: Currency = picked ?? (currencyPinned ? defaultCurrency : tzCurrency);
  const startTrial = trialEligible && !forcePaid;

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="mode" value={startTrial ? "trial" : "paid"} />
      {defaultPlan ? <input type="hidden" name="plan" value={defaultPlan} /> : null}
      <div>
        <label htmlFor="no-org" className="block text-sm font-semibold">Organisation name</label>
        <input
          id="no-org"
          name="orgName"
          required
          maxLength={80}
          placeholder="e.g. Acme Financial Services"
          autoComplete="organization"
          className={`mt-2 ${inputClass}`}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="no-name" className="block text-sm font-semibold">Your name</label>
          <input
            id="no-name"
            name="name"
            required
            maxLength={80}
            defaultValue={name}
            autoComplete="name"
            className={`mt-2 ${inputClass}`}
          />
        </div>
        <div>
          <label htmlFor="no-title" className="block text-sm font-semibold">Job title</label>
          <input
            id="no-title"
            name="title"
            maxLength={80}
            defaultValue={title}
            autoComplete="organization-title"
            placeholder="e.g. Head of Product"
            className={`mt-2 ${inputClass}`}
          />
        </div>
      </div>
      <fieldset>
        <legend className="text-sm font-semibold">Billing currency</legend>
        <div className="mt-2 flex gap-2">
          {(["gbp", "usd"] as const).map((c) => (
            <label
              key={c}
              className={`cursor-pointer rounded-lg border px-4 py-2 text-sm font-semibold ${
                currency === c ? "border-accent text-ink" : "border-ink/20 text-ink/70"
              }`}
            >
              <input
                type="radio"
                name="currency"
                value={c}
                checked={currency === c}
                onChange={() => setPicked(c)}
                className="sr-only"
              />
              {c === "gbp" ? "GBP (£)" : "USD ($)"}
            </label>
          ))}
        </div>
      </fieldset>
      <Submit className="w-full">
        {startTrial ? "Start 14-day free trial" : "Create workspace & choose a plan"}
      </Submit>
      <Result state={state} />
    </form>
  );
}

export function BillingPortalButton({ action }: { action: (prev: FormState) => Promise<FormState> }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction}>
      <Submit>Manage payment method &amp; invoices</Submit>
      <Result state={state} />
    </form>
  );
}

export function OverageCapForm({
  action,
  currentCap,
  includedCredits,
  maxCap,
  overagePer100Label,
}: {
  action: Action;
  currentCap: number;
  includedCredits: number;
  maxCap: number;
  overagePer100Label: string;
}) {
  const [state, formAction] = useActionState(action, {});
  const [cap, setCap] = useState(String(currentCap));
  const presets = [
    { label: "0 (Hard stop)", value: 0 },
    { label: `+${includedCredits.toLocaleString("en-GB")} (1×)`, value: Math.min(includedCredits, maxCap) },
    { label: `+${(includedCredits * 2).toLocaleString("en-GB")} (2×)`, value: Math.min(includedCredits * 2, maxCap) },
  ];

  return (
    <form action={formAction} className="space-y-3">
      <p className="text-sm text-ink/75">
        Credits beyond your {includedCredits.toLocaleString("en-GB")} monthly allowance are billed at{" "}
        <strong>{overagePer100Label} per 100 credits</strong>, stopped automatically at your safety cap below (max{" "}
        {maxCap.toLocaleString("en-GB")}).
      </p>
      <div className="flex flex-wrap gap-2">
        {presets.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => setCap(String(p.value))}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
              Number(cap) === p.value ? "border-accent text-accent" : "border-ink/20 text-ink/75 hover:border-ink/40"
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label htmlFor="overage-cap" className="sr-only">Monthly overage cap in credits</label>
        <input
          id="overage-cap"
          name="cap"
          type="number"
          min={0}
          max={maxCap}
          step={1}
          value={cap}
          onChange={(e) => setCap(e.target.value)}
          className={`${inputClass} sm:w-48`}
        />
        <Submit>Save safety cap</Submit>
      </div>
      <Result state={state} />
    </form>
  );
}

export function PlanPicker({
  action,
  currentPlan,
  hasActiveSubscription,
  defaultCurrency,
  highlightedPlan,
  stripeReady,
  enterpriseUrl,
}: {
  action: Action;
  currentPlan: PlanId;
  hasActiveSubscription: boolean;
  defaultCurrency: Currency;
  highlightedPlan?: PaidPlanId;
  stripeReady: boolean;
  enterpriseUrl: string;
}) {
  const [state, formAction] = useActionState(action, {});
  const [currency, setCurrency] = useState<Currency>(defaultCurrency);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink/75">
          Flat monthly team pricing — invite occasional signers and viewers without per-seat surprises.
        </p>
        <div className="inline-flex rounded-lg border border-ink/15 p-0.5 text-xs font-semibold">
          {(["gbp", "usd"] as const).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCurrency(c)}
              className={`rounded-md px-3 py-1.5 transition ${
                currency === c ? "bg-accent text-on-accent" : "text-ink/75 hover:text-ink"
              }`}
            >
              {c === "gbp" ? "GBP (£)" : "USD ($)"}
            </button>
          ))}
        </div>
      </div>

      <Result state={state} />

      <div className="mt-5 grid gap-4 md:grid-cols-3">
        {PAID_PLANS.map((id) => {
          const plan = PLANS[id];
          const isCurrent = hasActiveSubscription && currentPlan === id;
          const isHighlighted = highlightedPlan === id || (!highlightedPlan && id === "team");
          return (
            <div
              key={id}
              className={`flex flex-col rounded-2xl border p-5 ${
                isHighlighted ? "border-accent/60 bg-surface" : "border-ink/15"
              }`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-lg font-semibold">{plan.name}</h3>
                {isCurrent ? (
                  <span className="rounded-full bg-good/15 px-2.5 py-0.5 text-xs font-semibold text-good">Current</span>
                ) : null}
              </div>
              <p className="mt-1 text-sm text-ink/70">{plan.tagline}</p>
              <p className="mt-4 text-3xl font-bold tracking-tight">
                {formatMoney(plan.monthlyPrice![currency], currency)}
                <span className="text-sm font-normal text-muted"> / month</span>
              </p>
              {plan.overagePer100 ? (
                <p className="mt-1 text-xs text-muted">
                  Then {formatMoney(plan.overagePer100[currency], currency)} per 100 extra credits (capped)
                </p>
              ) : null}
              <ul className="mt-4 flex-1 space-y-2 text-sm text-ink/80">
                {plan.highlights.map((h) => (
                  <li key={h} className="flex items-start gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-good" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
              {!hasActiveSubscription ? (
                <form action={formAction} className="mt-6">
                  <input type="hidden" name="plan" value={id} />
                  <input type="hidden" name="currency" value={currency} />
                  <Submit className="w-full">
                    {stripeReady ? `Choose ${plan.name}` : `Upgrade to ${plan.name}`}
                  </Submit>
                </form>
              ) : null}
            </div>
          );
        })}
      </div>

      <div className="mt-4 flex flex-col justify-between gap-4 rounded-2xl border border-ink/15 p-5 sm:flex-row sm:items-center">
        <div>
          <h3 className="font-semibold">Enterprise</h3>
          <p className="mt-1 text-sm text-ink/75">
            More than 50 people, invoice billing, security review, Data Processing Addendum, or private deployment.
          </p>
        </div>
        <a
          href={enterpriseUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-ink/25 px-4 py-2 text-sm font-semibold hover:border-accent hover:text-accent"
        >
          Talk to us <ArrowUpRight className="h-4 w-4" />
        </a>
      </div>
    </div>
  );
}

const ALL_PLANS: PlanId[] = ["trial", "starter", "team", "business", "enterprise", "complimentary"];
const ALL_STATUSES: BillingStatus[] = ["trialing", "active", "past_due", "canceled", "expired", "complimentary"];

export function AdminPlanOverrideForm({
  action,
  orgId,
  plan,
  status,
}: {
  action: Action;
  orgId: string;
  plan: PlanId;
  status: BillingStatus;
}) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="flex flex-wrap items-center gap-1.5">
      <input type="hidden" name="orgId" value={orgId} />
      <select name="plan" defaultValue={plan} aria-label="Plan" className="rounded border border-ink/20 bg-transparent px-1.5 py-1 text-xs">
        {ALL_PLANS.map((p) => (
          <option key={p} value={p}>{PLANS[p].name}</option>
        ))}
      </select>
      <select name="status" defaultValue={status} aria-label="Billing status" className="rounded border border-ink/20 bg-transparent px-1.5 py-1 text-xs">
        {ALL_STATUSES.map((s) => (
          <option key={s} value={s}>{s}</option>
        ))}
      </select>
      <button type="submit" className="rounded bg-ink/10 px-2 py-1 text-xs font-semibold hover:bg-accent hover:text-on-accent">
        Save
      </button>
      {state.message ? <span className="text-xs text-good">{state.message}</span> : null}
      {state.error ? <span className="text-xs text-bad">{state.error}</span> : null}
    </form>
  );
}

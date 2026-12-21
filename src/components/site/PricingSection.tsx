"use client";

import { useState, useSyncExternalStore } from "react";
import { ArrowRight, ArrowUpRight, Check } from "lucide-react";
import { currencyFromTimeZone, formatMoney, PAID_PLANS, PLANS, type Currency } from "@/lib/app/plans";
import { GET_STARTED_URL, TALK_TO_US_URL } from "./content";

const noopSubscribe = () => () => {};

function readBrowserCurrency(fallback: Currency): Currency {
  try {
    return currencyFromTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone) ?? fallback;
  } catch {
    return fallback;
  }
}

export default function PricingSection({
  defaultCurrency = "gbp",
  fromGeo = false,
}: {
  defaultCurrency?: Currency;
  fromGeo?: boolean;
}) {
  const [picked, setPicked] = useState<Currency | null>(null);
  // When running without Vercel/Cloudflare edge geo headers (e.g. localhost), refine using the browser's local timezone.
  const tzCurrency = useSyncExternalStore(
    noopSubscribe,
    () => readBrowserCurrency(defaultCurrency),
    () => defaultCurrency
  );
  const currency: Currency = picked ?? (fromGeo ? defaultCurrency : tzCurrency);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="max-w-2xl text-base leading-relaxed text-ink/80">
          Every workspace starts with a <strong>14-day free trial</strong> (up to 5 people, 45 AI credits, no card required).
          Flat monthly team pricing — invite occasional signers and viewers without per-seat surprises.
        </p>
        <div
          role="group"
          aria-label="Choose currency"
          className="inline-flex shrink-0 rounded-lg border border-ink/15 p-0.5 text-xs font-semibold"
        >
          {(["gbp", "usd"] as const).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setPicked(c)}
              aria-pressed={currency === c}
              className={`rounded-md px-3 py-1.5 transition ${
                currency === c ? "bg-accent text-on-accent" : "text-ink/75 hover:text-ink"
              }`}
            >
              {c === "gbp" ? "GBP (£)" : "USD ($)"}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-8 grid gap-4 md:grid-cols-3">
        {PAID_PLANS.map((id) => {
          const plan = PLANS[id];
          const featured = id === "team";
          return (
            <div
              key={id}
              className={`flex flex-col rounded-2xl border p-6 ${
                featured ? "border-accent/60 bg-surface shadow-[0_8px_30px_rgba(184,68,42,0.08)]" : "border-ink/15 bg-surface/50"
              }`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-lg font-bold">{plan.name}</h3>
                {featured ? (
                  <span className="rounded-full bg-accent/10 px-2.5 py-0.5 text-xs font-semibold text-accent">
                    Most popular
                  </span>
                ) : null}
              </div>
              <p className="mt-1.5 text-sm text-ink/75">{plan.tagline}</p>
              <p className="mt-5 text-4xl font-bold tracking-tight">
                {formatMoney(plan.monthlyPrice![currency], currency)}
                <span className="text-sm font-normal text-muted"> / month</span>
              </p>
              {plan.overagePer100 ? (
                <p className="mt-1.5 text-xs text-muted">
                  Overage: {formatMoney(plan.overagePer100[currency], currency)} per 100 extra credits, with a configurable
                  safety cap.
                </p>
              ) : null}
              <ul className="mt-5 flex-1 space-y-2.5 text-sm text-ink/85">
                {plan.highlights.map((h) => (
                  <li key={h} className="flex items-start gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-good" aria-hidden="true" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
              <a
                href={`${GET_STARTED_URL}?currency=${currency}`}
                className={`mt-6 inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors ${
                  featured
                    ? "bg-accent text-on-accent hover:bg-accent-hover"
                    : "border border-ink/25 hover:border-accent hover:text-accent"
                }`}
              >
                Start 14-day free trial <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>
          );
        })}
      </div>

      <div className="mt-5 flex flex-col justify-between gap-4 rounded-2xl border border-ink/15 bg-surface p-6 sm:flex-row sm:items-center">
        <div className="max-w-2xl">
          <h3 className="text-lg font-bold">Enterprise</h3>
          <p className="mt-1 text-sm leading-relaxed text-ink/80 sm:text-base">
            More than 50 people, high-volume AI credit pools, invoice billing, Data Processing Addendum, security review, or
            private deployment options.
          </p>
        </div>
        <a
          href={TALK_TO_US_URL}
          className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-ink/25 px-5 py-2.5 text-sm font-semibold transition-colors hover:border-accent hover:text-accent"
        >
          Talk to us <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
        </a>
      </div>

      <p className="mt-4 text-xs leading-relaxed text-muted">
        <strong>How AI credits work:</strong> 1 full multi-model review (Anthropic, OpenAI and Google) uses 3 credits; an
        agent question, drift check, suggested fix, Jira check or MCP/API check uses 1 credit. Locked records always remain
        readable, cryptographically verifiable and exportable — even if you cancel.
      </p>
    </div>
  );
}

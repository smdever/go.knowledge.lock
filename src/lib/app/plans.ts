/**
 * Knowledge Lock plans, limits, pricing (GBP & USD), and credit helpers.
 * Pure module (no Node or DB imports) so the marketing site, /app/billing, /app/admin
 * and server-side quota enforcement all read from one source of truth.
 */

export type PlanId = "trial" | "starter" | "team" | "business" | "enterprise" | "complimentary";
export type PaidPlanId = "starter" | "team" | "business";
export type Currency = "gbp" | "usd";
export type BillingStatus = "trialing" | "active" | "past_due" | "canceled" | "expired" | "complimentary";

export const TRIAL_DAYS = 14;
export const PAID_PLANS: readonly PaidPlanId[] = ["starter", "team", "business"];

export interface PlanLimits {
  /** Maximum total members + pending invites. Null means unlimited. */
  members: number | null;
  /** Maximum active requirements records (non-archived drafts + active non-retired/non-superseded locks). Null = unlimited. */
  activeRecords: number | null;
  /** Included AI credits: for trial, total over the 14 days; for paid plans, per billing period. */
  includedCredits: number;
  /** Maximum AI credits per rolling UTC hour (burst protection). */
  hourlyBurstCredits: number;
  /** Default monthly overage cap in credits (0 = hard stop at 100% included). */
  defaultOverageCap: number;
  /** Hard ceiling an owner may raise their monthly overage cap to. */
  maxOverageCap: number;
  /** Maximum active API keys. */
  apiKeys: number;
  /** API + MCP hourly request limit per key. */
  apiHourlyLimit: number;
  /** API + MCP daily request limit per organisation. */
  apiDailyLimit: number;
  /** Whether Jira webhook automatic re-checks are enabled on this plan. */
  jiraAutoCheck: boolean;
  /** Maximum automatic Jira webhook checks per hour. */
  jiraAutoCheckHourlyLimit: number;
  /** Whether owners can enforce org-wide required passkeys for sign-offs. */
  requirePasskeysFeature: boolean;
}

export interface PlanSpec {
  id: PlanId;
  name: string;
  tagline: string;
  /** Monthly flat price (null for non-self-serve plans). */
  monthlyPrice: { gbp: number; usd: number } | null;
  /** Overage price per 100 credits above includedCredits (null when overages aren't billed). */
  overagePer100: { gbp: number; usd: number } | null;
  limits: PlanLimits;
  highlights: string[];
}

export type CustomLimits = Partial<PlanLimits>;

export const PLANS: Record<PlanId, PlanSpec> = {
  trial: {
    id: "trial",
    name: "14-day free trial",
    tagline: "Try Knowledge Lock with your own team. No card required.",
    monthlyPrice: { gbp: 0, usd: 0 },
    overagePer100: null,
    limits: {
      members: 5,
      activeRecords: 5,
      includedCredits: 45,
      hourlyBurstCredits: 15,
      defaultOverageCap: 0,
      maxOverageCap: 0,
      apiKeys: 1,
      apiHourlyLimit: 100,
      apiDailyLimit: 500,
      jiraAutoCheck: false,
      jiraAutoCheckHourlyLimit: 0,
      requirePasskeysFeature: false,
    },
    highlights: [
      "Up to 5 team members",
      "Up to 5 active records plus your policy",
      "45 AI credits included (~10 full reviews + 15 checks)",
      "Slack, Teams, manual Jira checks, API & MCP",
    ],
  },
  starter: {
    id: "starter",
    name: "Starter",
    tagline: "For a small team locking its first specs, policies and agent rules.",
    monthlyPrice: { gbp: 59, usd: 79 },
    overagePer100: { gbp: 10, usd: 13 },
    limits: {
      members: 5,
      activeRecords: null,
      includedCredits: 300,
      hourlyBurstCredits: 60,
      defaultOverageCap: 300,
      maxOverageCap: 1500,
      apiKeys: 5,
      apiHourlyLimit: 500,
      apiDailyLimit: 5000,
      jiraAutoCheck: true,
      jiraAutoCheckHourlyLimit: 30,
      requirePasskeysFeature: false,
    },
    highlights: [
      "Up to 5 team members",
      "Unlimited locked records and versions",
      "300 AI credits / month (overage billed per 100)",
      "Slack, Teams, Jira auto-checks, API & MCP",
    ],
  },
  team: {
    id: "team",
    name: "Team",
    tagline: "For cross-functional product, compliance and engineering teams.",
    monthlyPrice: { gbp: 179, usd: 229 },
    overagePer100: { gbp: 9, usd: 12 },
    limits: {
      members: 20,
      activeRecords: null,
      includedCredits: 1200,
      hourlyBurstCredits: 180,
      defaultOverageCap: 1200,
      maxOverageCap: 6000,
      apiKeys: 10,
      apiHourlyLimit: 1000,
      apiDailyLimit: 10000,
      jiraAutoCheck: true,
      jiraAutoCheckHourlyLimit: 100,
      requirePasskeysFeature: true,
    },
    highlights: [
      "Up to 20 team members",
      "Unlimited locked records and versions",
      "1,200 AI credits / month (overage billed per 100)",
      "Organisation-wide required passkey sign-offs",
      "Higher API, MCP and Jira auto-check limits",
    ],
  },
  business: {
    id: "business",
    name: "Business",
    tagline: "For multiple business units running AI-assisted delivery at scale.",
    monthlyPrice: { gbp: 449, usd: 579 },
    overagePer100: { gbp: 8, usd: 10 },
    limits: {
      members: 50,
      activeRecords: null,
      includedCredits: 4000,
      hourlyBurstCredits: 400,
      defaultOverageCap: 4000,
      maxOverageCap: 20000,
      apiKeys: 25,
      apiHourlyLimit: 2500,
      apiDailyLimit: 25000,
      jiraAutoCheck: true,
      jiraAutoCheckHourlyLimit: 250,
      requirePasskeysFeature: true,
    },
    highlights: [
      "Up to 50 team members",
      "Unlimited locked records and versions",
      "4,000 AI credits / month (overage billed per 100)",
      "Required passkeys + highest self-serve API & Jira limits",
      "Priority email support",
    ],
  },
  enterprise: {
    id: "enterprise",
    name: "Enterprise",
    tagline: "Custom seats, invoice billing, security review and private deployment roadmap.",
    monthlyPrice: null,
    overagePer100: null,
    limits: {
      members: null,
      activeRecords: null,
      includedCredits: 20000,
      hourlyBurstCredits: 1000,
      defaultOverageCap: 20000,
      maxOverageCap: 100000,
      apiKeys: 50,
      apiHourlyLimit: 5000,
      apiDailyLimit: 100000,
      jiraAutoCheck: true,
      jiraAutoCheckHourlyLimit: 500,
      requirePasskeysFeature: true,
    },
    highlights: [
      "Custom team size and AI credit volume",
      "Invoice billing and Data Processing Addendum",
      "Dedicated onboarding and architecture review",
      "Private deployment options",
    ],
  },
  complimentary: {
    id: "complimentary",
    name: "Design partner",
    tagline: "Complimentary access for early design partners.",
    monthlyPrice: null,
    overagePer100: null,
    limits: {
      members: 50,
      activeRecords: null,
      includedCredits: 2000,
      hourlyBurstCredits: 300,
      defaultOverageCap: 0,
      maxOverageCap: 0,
      apiKeys: 10,
      apiHourlyLimit: 1000,
      apiDailyLimit: 10000,
      jiraAutoCheck: true,
      jiraAutoCheckHourlyLimit: 100,
      requirePasskeysFeature: true,
    },
    highlights: ["Complimentary partner access"],
  },
};

export const isPlanId = (v: unknown): v is PlanId => typeof v === "string" && v in PLANS;
export const isPaidPlanId = (v: unknown): v is PaidPlanId => v === "starter" || v === "team" || v === "business";
export const isCurrency = (v: unknown): v is Currency => v === "gbp" || v === "usd";

export function formatMoney(amount: number, currency: Currency): string {
  const symbol = currency === "gbp" ? "£" : "$";
  return Number.isInteger(amount) ? `${symbol}${amount}` : `${symbol}${amount.toFixed(2)}`;
}

const GBP_COUNTRIES = new Set(["GB", "UK", "JE", "GG", "IM", "GI"]);
const GBP_TIMEZONES = new Set([
  "Europe/London",
  "Europe/Belfast",
  "Europe/Guernsey",
  "Europe/Jersey",
  "Europe/Isle_of_Man",
  "Europe/Gibraltar",
  "GB",
  "GB-Eire",
]);

/** Maps an ISO 3166-1 alpha-2 country code to GBP (UK & Crown Dependencies) or USD (US & international). */
export function currencyFromCountry(country: string | null | undefined): Currency | null {
  const code = country?.trim().toUpperCase();
  if (!code || code === "XX" || code === "T1") return null;
  return GBP_COUNTRIES.has(code) ? "gbp" : "usd";
}

/** Maps an IANA timezone (e.g. "America/Panama", "Europe/London") to GBP or USD when geo headers aren't present. */
export function currencyFromTimeZone(timeZone: string | null | undefined): Currency | null {
  const tz = timeZone?.trim();
  if (!tz) return null;
  return GBP_TIMEZONES.has(tz) ? "gbp" : "usd";
}

/** Fallback currency from Accept-Language when geo headers aren't present (e.g. local dev). */
export function currencyFromAcceptLanguage(header: string | null | undefined): Currency {
  if (!header?.trim()) return "gbp";
  const primary = header.split(",")[0]?.split(";")[0]?.trim() ?? "";
  if (/-GB$/i.test(primary)) return "gbp";
  return primary ? "usd" : "gbp";
}

/** Detects visitor currency plus whether it came from an edge IP geo header (Vercel/Cloudflare) or fallback. */
export function detectCurrencyWithSource(h: { get(name: string): string | null }): { currency: Currency; fromGeo: boolean } {
  const geo = currencyFromCountry(h.get("x-vercel-ip-country") ?? h.get("cf-ipcountry"));
  if (geo) return { currency: geo, fromGeo: true };
  return { currency: currencyFromAcceptLanguage(h.get("accept-language")), fromGeo: false };
}

/** Detects visitor currency from Vercel/Cloudflare geo headers with Accept-Language fallback (zero IP storage or cookies). */
export function detectCurrencyFromHeaders(h: { get(name: string): string | null }): Currency {
  return detectCurrencyWithSource(h).currency;
}

/** Merges plan defaults with optional per-org custom limits and computes the active credit cap. */
export function effectiveLimits(
  plan: PlanId,
  customLimits?: CustomLimits | null,
  overageCapCredits?: number | null
): PlanLimits & { effectiveOverageCap: number; totalAllowedCredits: number } {
  const base = PLANS[plan]?.limits ?? PLANS.trial.limits;
  const merged: PlanLimits = { ...base, ...(customLimits ?? {}) };
  const rawCap = overageCapCredits === null || overageCapCredits === undefined ? merged.defaultOverageCap : overageCapCredits;
  const effectiveOverageCap = Math.max(0, Math.min(Math.floor(rawCap), merged.maxOverageCap));
  return {
    ...merged,
    effectiveOverageCap,
    totalAllowedCredits: merged.includedCredits + effectiveOverageCap,
  };
}

export interface BillingWriteCheck {
  writable: boolean;
  reason?: "trial_expired" | "plan_inactive";
}

/**
 * Days a paid organisation keeps working after a payment first fails, while Stripe retries the card.
 * KL_PAST_DUE_GRACE_DAYS overrides it (0 locks at once, as before). Match it to the retry schedule in
 * Stripe's Subscriptions and emails settings.
 */
export function pastDueGraceDays(): number {
  const raw = Number(process.env.KL_PAST_DUE_GRACE_DAYS);
  return Number.isFinite(raw) && raw >= 0 ? Math.min(raw, 60) : 14;
}

/** When a past-due organisation stops being writable, or null if it isn't past due. */
export function pastDueGraceEndsAt(billing: { billingStatus: BillingStatus; pastDueSince?: Date | null }): Date | null {
  if (billing.billingStatus !== "past_due" || !billing.pastDueSince) return null;
  return new Date(billing.pastDueSince.getTime() + pastDueGraceDays() * 86_400_000);
}

/** Whether the organisation's billing state permits mutations, AI calls, Jira auto-checks, API and MCP. */
export function checkBillingWritable(
  billing: { plan: PlanId; billingStatus: BillingStatus; trialEndsAt: Date | null; pastDueSince?: Date | null },
  now = new Date()
): BillingWriteCheck {
  if (billing.billingStatus === "complimentary" || billing.billingStatus === "active") return { writable: true };
  if (billing.billingStatus === "past_due") {
    // A failed payment keeps working for the grace period while Stripe retries the card.
    const graceEnds = pastDueGraceEndsAt(billing);
    if (graceEnds && graceEnds.getTime() > now.getTime()) return { writable: true };
    return { writable: false, reason: "plan_inactive" };
  }
  if (billing.billingStatus === "trialing") {
    if (billing.trialEndsAt && billing.trialEndsAt.getTime() <= now.getTime()) {
      return { writable: false, reason: "trial_expired" };
    }
    return { writable: true };
  }
  if (billing.billingStatus === "expired") return { writable: false, reason: "trial_expired" };
  return { writable: false, reason: "plan_inactive" };
}

/** Whole days remaining in a trial (minimum 0), or null if not trialing. */
export function trialDaysLeft(trialEndsAt: Date | null, now = new Date()): number | null {
  if (!trialEndsAt) return null;
  return Math.max(0, Math.ceil((trialEndsAt.getTime() - now.getTime()) / 86_400_000));
}

/**
 * Conservative blended cost estimate in USD from raw provider token totals for internal ops telemetry.
 * (Actual invoice depends on model mix; ~$3/M input, ~$15/M output keeps margins safely observable.)
 */
export function estimateAiCostUsd(inputTokens: number, outputTokens: number): number {
  return (inputTokens * 3 + outputTokens * 15) / 1_000_000;
}

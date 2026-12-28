import { postgresStore } from "@/lib/demo/store/postgres";
import type { ModelUsage } from "@/lib/demo/models/call";
import { appUrl } from "@/lib/mode";
import { appDb } from "./db";
import { noticeEmail, sendEmail } from "./email";
import { AppError, assertOrgOpen } from "./orgs";
import {
  checkBillingWritable,
  effectiveLimits,
  estimateAiCostUsd,
  formatMoney,
  isCurrency,
  isPlanId,
  PLANS,
  type BillingStatus,
  type Currency,
  type CustomLimits,
  type PlanId,
} from "./plans";

export interface OrgBilling {
  orgId: string;
  orgName: string;
  plan: PlanId;
  billingStatus: BillingStatus;
  currency: Currency;
  trialEndsAt: Date | null;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  /** When the latest payment first failed, while billing status is past_due. */
  pastDueSince: Date | null;
  overageCapCredits: number | null;
  customLimits: CustomLimits | null;
  closing: { by: string; deleteAfter: Date } | null;
}

export interface OrgUsageSummary {
  periodKey: string;
  usedCredits: number;
  includedCredits: number;
  overageCredits: number;
  effectiveOverageCap: number;
  maxOverageCap: number;
  totalAllowedCredits: number;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
}

const VALID_STATUS = new Set<BillingStatus>(["trialing", "active", "past_due", "canceled", "expired", "complimentary"]);

function normalizeStatus(v: unknown): BillingStatus {
  return typeof v === "string" && VALID_STATUS.has(v as BillingStatus) ? (v as BillingStatus) : "expired";
}

export async function getOrgBilling(orgId: string): Promise<OrgBilling | null> {
  const db = await appDb();
  const [row] = await db<{
    orgId: string;
    orgName: string;
    plan: string;
    billingStatus: string;
    currency: string;
    trialEndsAt: Date | null;
    stripeCustomerId: string | null;
    stripeSubscriptionId: string | null;
    currentPeriodStart: Date | null;
    currentPeriodEnd: Date | null;
    pastDueSince: Date | null;
    overageCapCredits: number | null;
    customLimits: CustomLimits | null;
    closingBy: string | null;
    deleteAfter: Date | null;
  }[]>`
    SELECT id AS "orgId", name AS "orgName", plan, billing_status AS "billingStatus", currency,
           trial_ends_at AS "trialEndsAt", stripe_customer_id AS "stripeCustomerId",
           stripe_subscription_id AS "stripeSubscriptionId", current_period_start AS "currentPeriodStart",
           current_period_end AS "currentPeriodEnd", past_due_since AS "pastDueSince", overage_cap_credits AS "overageCapCredits",
           custom_limits AS "customLimits", closing_by_name AS "closingBy", delete_after AS "deleteAfter"
    FROM kl_organisations WHERE id = ${orgId}`;
  if (!row) return null;
  return {
    orgId: row.orgId,
    orgName: row.orgName,
    plan: isPlanId(row.plan) ? row.plan : "trial",
    billingStatus: normalizeStatus(row.billingStatus),
    currency: isCurrency(row.currency) ? row.currency : "gbp",
    trialEndsAt: row.trialEndsAt,
    stripeCustomerId: row.stripeCustomerId,
    stripeSubscriptionId: row.stripeSubscriptionId,
    currentPeriodStart: row.currentPeriodStart,
    currentPeriodEnd: row.currentPeriodEnd,
    pastDueSince: row.pastDueSince,
    overageCapCredits: row.overageCapCredits,
    customLimits: row.customLimits,
    closing: row.deleteAfter ? { by: row.closingBy ?? "", deleteAfter: row.deleteAfter } : null,
  };
}

/** Billing period key for credit accounting: lifetime for trials, Stripe cycle for paid orgs, UTC month otherwise. */
export function periodKeyFor(org: Pick<OrgBilling, "plan" | "currentPeriodStart">, now = new Date()): string {
  if (org.plan === "trial") return "trial";
  if (org.currentPeriodStart) return `period:${org.currentPeriodStart.toISOString().slice(0, 10)}`;
  return `month:${now.toISOString().slice(0, 7)}`;
}

/** Ensures an organisation is neither closing nor lapsed/expired. Locked records always remain readable and verifiable. */
export async function assertOrgActive(orgId: string): Promise<OrgBilling> {
  await assertOrgOpen(orgId);
  const billing = await getOrgBilling(orgId);
  if (!billing) throw new AppError("Organisation not found.", 404, "not_found");
  const check = checkBillingWritable(billing);
  if (!check.writable) {
    if (check.reason === "trial_expired" && billing.billingStatus === "trialing") {
      const db = await appDb();
      await db`UPDATE kl_organisations SET billing_status = 'expired' WHERE id = ${orgId} AND billing_status = 'trialing'`.catch(() => {});
    }
    if (check.reason === "trial_expired") {
      throw new AppError(
        `Your 14-day free trial for ${billing.orgName} has ended. Locked records stay readable and verifiable — an owner can upgrade on the Billing page to carry on.`,
        402,
        "plan_inactive"
      );
    }
    throw new AppError(
      `${billing.orgName} doesn't have an active plan right now. Locked records stay readable and verifiable — an owner can update billing to resume.`,
      402,
      "plan_inactive"
    );
  }
  return billing;
}

// ---------- AI credit & token metering ----------

async function notifyUsageThreshold(
  org: OrgBilling,
  periodKey: string,
  level: "80" | "100" | "cap",
  used: number,
  included: number,
  totalAllowed: number
) {
  const rank = { "80": 1, "100": 2, cap: 3 } as const;
  const db = await appDb();
  const claimed = await db`
    UPDATE kl_organisations
    SET usage_alert_period = ${periodKey}, usage_alert_level = ${level}
    WHERE id = ${org.orgId}
      AND (
        usage_alert_period IS DISTINCT FROM ${periodKey}
        OR usage_alert_level IS NULL
        OR (CASE usage_alert_level WHEN '80' THEN 1 WHEN '100' THEN 2 WHEN 'cap' THEN 3 ELSE 0 END) < ${rank[level]}
      )
    RETURNING id`;
  if (!claimed.length) return;

  const owners = await db<{ email: string }[]>`SELECT email FROM kl_members WHERE org_id = ${org.orgId} AND role = 'owner'`;
  const spec = PLANS[org.plan];
  const overageNote = spec.overagePer100
    ? `Additional usage is billed at ${formatMoney(spec.overagePer100[org.currency], org.currency)} per 100 credits, up to your safety cap of ${totalAllowed.toLocaleString("en-GB")} total credits.`
    : "";

  const mail =
    level === "cap"
      ? noticeEmail({
          orgName: org.orgName,
          subject: `${org.orgName} has reached its AI credit limit`,
          heading: "AI credit limit reached",
          lines: [
            `${org.orgName} has used ${used.toLocaleString("en-GB")} of its ${totalAllowed.toLocaleString("en-GB")} available AI credits${org.plan === "trial" ? " in the 14-day free trial" : " this billing period"}.`,
            org.plan === "trial"
              ? "Upgrade to a paid plan on the Billing page to keep reviewing records and running checks. Your locked records remain readable and verifiable."
              : "AI reviews, agent Q&A and drift checks are paused until the next billing cycle — or raise your monthly overage cap on the Billing page.",
          ],
          cta: "Open Billing",
          url: `${appUrl()}/app/billing`,
        })
      : level === "100"
        ? noticeEmail({
            orgName: org.orgName,
            subject: `${org.orgName} has used 100% of included AI credits`,
            heading: "Included AI credits used — overage active",
            lines: [
              `${org.orgName} has used all ${included.toLocaleString("en-GB")} AI credits included in ${spec.name} this period.`,
              overageNote || "You can check usage or change plan on the Billing page.",
            ],
            cta: "Review usage & cap",
            url: `${appUrl()}/app/billing`,
          })
        : noticeEmail({
            orgName: org.orgName,
            subject: `${org.orgName} has used 80% of its included AI credits`,
            heading: "80% of included AI credits used",
            lines: [
              `${org.orgName} has used ${used.toLocaleString("en-GB")} of ${included.toLocaleString("en-GB")} included AI credits${org.plan === "trial" ? " in your free trial" : " this period"}.`,
              org.plan === "trial"
                ? "You can upgrade any time on the Billing page so your team isn't interrupted."
                : overageNote || "You can manage your overage cap on the Billing page.",
            ],
            cta: "Open Billing",
            url: `${appUrl()}/app/billing`,
          });

  for (const o of owners) {
    await sendEmail(o.email, mail.subject, mail.html, mail.text).catch((err) => console.error("[knowledge-lock] usage email", err));
  }
}

export interface ChargeReceipt {
  orgId: string;
  periodKey: string;
  hourKey: string;
  usedAfter: number;
  totalAllowed: number;
}

/**
 * Atomically charges AI credits against:
 *  1. The org's active billing state (no spend if closing/expired/lapsed)
 *  2. Separate global trial vs paid daily circuit-breakers (prevents noisy-neighbour outages)
 *  3. Per-org hourly burst limit
 *  4. Per-org period credit cap (included + owner-configured overage cap)
 */
export async function chargeOrgAi(orgId: string, credits: number): Promise<ChargeReceipt> {
  const org = await assertOrgActive(orgId);
  const limits = effectiveLimits(org.plan, org.customLimits, org.overageCapCredits);
  const now = new Date();
  const hourKey = now.toISOString().slice(0, 13);
  const dayKey = hourKey.slice(0, 10);
  const periodKey = periodKeyFor(org, now);

  // 1. Isolated global emergency circuit-breaker (trial pool cannot affect paid customers).
  const isTrial = org.plan === "trial";
  const globalLimit = Number(
    isTrial ? process.env.KL_TRIAL_GLOBAL_DAILY_CREDITS || 500 : process.env.KL_PAID_GLOBAL_DAILY_CREDITS || 10000
  );
  const globalBucket = isTrial ? `trial-global:${dayKey}` : `paid-global:${dayKey}`;
  const globalCount = await postgresStore.incrementUsage(globalBucket, credits);
  if (globalCount > globalLimit) {
    throw new AppError(
      isTrial
        ? "Free trial AI capacity is temporarily busy today. Please try again tomorrow, or upgrade on the Billing page for dedicated capacity."
        : "Platform AI capacity limit reached for today. Please contact support.",
      429,
      "rate_limited"
    );
  }

  // 2. Per-org hourly burst protection.
  const burstCount = await postgresStore.incrementUsage(`org-burst:${orgId}:${hourKey}`, credits);
  if (burstCount > limits.hourlyBurstCredits) {
    throw new AppError(
      `Your organisation has reached its hourly limit of ${limits.hourlyBurstCredits} AI credits. Please try again in the next hour.`,
      429,
      "rate_limited"
    );
  }

  // 3. Atomic per-org period cap check + increment (row lock on the org prevents concurrent over-spend).
  const db = await appDb();
  const usedAfter = await db.begin(async (tx) => {
    await tx`SELECT id FROM kl_organisations WHERE id = ${orgId} FOR UPDATE`;
    const [sum] = await tx<{ total: number }[]>`
      SELECT coalesce(sum(credits), 0)::int AS total
      FROM kl_ai_usage_hourly WHERE org_id = ${orgId} AND period_key = ${periodKey}`;
    const used = sum?.total ?? 0;
    if (used + credits > limits.totalAllowedCredits) {
      throw new AppError(
        isTrial
          ? `You've used all ${limits.includedCredits} AI credits in your 14-day free trial. Upgrade on the Billing page to keep reviewing and checking.`
          : `Your organisation has reached its monthly AI credit limit (${limits.totalAllowedCredits.toLocaleString("en-GB")} credits). An owner can raise the overage cap or upgrade on the Billing page.`,
        402,
        "quota_exceeded"
      );
    }
    await tx`
      INSERT INTO kl_ai_usage_hourly (org_id, period_key, hour_key, credits, updated_at)
      VALUES (${orgId}, ${periodKey}, ${hourKey}, ${credits}, now())
      ON CONFLICT (org_id, hour_key) DO UPDATE
      SET credits = kl_ai_usage_hourly.credits + EXCLUDED.credits,
          period_key = EXCLUDED.period_key,
          updated_at = now()`;
    return used + credits;
  });

  // 4. Fire threshold warning emails asynchronously (never block the AI request).
  const hitCap = usedAfter >= limits.totalAllowedCredits;
  const hitIncluded = usedAfter >= limits.includedCredits;
  const hit80 = limits.includedCredits > 0 && usedAfter >= Math.ceil(limits.includedCredits * 0.8);
  const level = hitCap ? "cap" : hitIncluded && limits.effectiveOverageCap > 0 ? "100" : hit80 ? "80" : null;
  if (level) {
    void notifyUsageThreshold(org, periodKey, level, usedAfter, limits.includedCredits, limits.totalAllowedCredits).catch(() => {});
  }

  return { orgId, periodKey, hourKey, usedAfter, totalAllowed: limits.totalAllowedCredits };
}

/** Records raw provider token telemetry for cost & gross-margin visibility on /app/admin. Best-effort. */
export async function recordAiTokens(receipt: Pick<ChargeReceipt, "orgId" | "periodKey" | "hourKey">, usage: ModelUsage): Promise<void> {
  if (usage.stub) return;
  try {
    const db = await appDb();
    const providerKey = usage.provider;
    await db`
      INSERT INTO kl_ai_usage_hourly (org_id, period_key, hour_key, credits, input_tokens, output_tokens, provider_calls, updated_at)
      VALUES (${receipt.orgId}, ${receipt.periodKey}, ${receipt.hourKey}, 0, ${usage.inputTokens}, ${usage.outputTokens},
              jsonb_build_object(${providerKey}::text, 1), now())
      ON CONFLICT (org_id, hour_key) DO UPDATE
      SET input_tokens = kl_ai_usage_hourly.input_tokens + EXCLUDED.input_tokens,
          output_tokens = kl_ai_usage_hourly.output_tokens + EXCLUDED.output_tokens,
          provider_calls = jsonb_set(
            coalesce(kl_ai_usage_hourly.provider_calls, '{}'::jsonb),
            ARRAY[${providerKey}::text],
            to_jsonb(coalesce((kl_ai_usage_hourly.provider_calls->>${providerKey}::text)::int, 0) + 1)
          ),
          updated_at = now()`;
  } catch (err) {
    console.warn("[knowledge-lock] recordAiTokens failed", (err as Error).message);
  }
}

export async function getOrgUsageSummary(org: OrgBilling): Promise<OrgUsageSummary> {
  const periodKey = periodKeyFor(org);
  const limits = effectiveLimits(org.plan, org.customLimits, org.overageCapCredits);
  const db = await appDb();
  const [row] = await db<{ credits: number; inputTokens: string; outputTokens: string }[]>`
    SELECT coalesce(sum(credits), 0)::int AS credits,
           coalesce(sum(input_tokens), 0)::text AS "inputTokens",
           coalesce(sum(output_tokens), 0)::text AS "outputTokens"
    FROM kl_ai_usage_hourly WHERE org_id = ${org.orgId} AND period_key = ${periodKey}`;
  const usedCredits = row?.credits ?? 0;
  const inputTokens = Number(row?.inputTokens ?? 0);
  const outputTokens = Number(row?.outputTokens ?? 0);
  return {
    periodKey,
    usedCredits,
    includedCredits: limits.includedCredits,
    overageCredits: Math.max(0, usedCredits - limits.includedCredits),
    effectiveOverageCap: limits.effectiveOverageCap,
    maxOverageCap: limits.maxOverageCap,
    totalAllowedCredits: limits.totalAllowedCredits,
    inputTokens,
    outputTokens,
    estimatedCostUsd: estimateAiCostUsd(inputTokens, outputTokens),
  };
}

// ---------- Non-AI resource caps ----------

export async function assertCanAddMember(orgId: string): Promise<void> {
  const org = await assertOrgActive(orgId);
  const limits = effectiveLimits(org.plan, org.customLimits, org.overageCapCredits);
  if (limits.members === null) return;
  const db = await appDb();
  const [counts] = await db<{ members: number; pending: number }[]>`
    SELECT
      (SELECT count(*)::int FROM kl_members WHERE org_id = ${orgId}) AS members,
      (SELECT count(*)::int FROM kl_invites WHERE org_id = ${orgId} AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now()) AS pending`;
  if ((counts?.members ?? 0) + (counts?.pending ?? 0) >= limits.members) {
    throw new AppError(
      `${PLANS[org.plan].name} includes up to ${limits.members} people (including pending invites). Upgrade on the Billing page to invite more.`,
      402,
      "plan_limit"
    );
  }
}

export async function assertCanCreateRecord(orgId: string, kind: "requirements" | "policy"): Promise<void> {
  const org = await assertOrgActive(orgId);
  if (kind === "policy") return;
  const limits = effectiveLimits(org.plan, org.customLimits, org.overageCapCredits);
  if (limits.activeRecords === null) return;
  const db = await appDb();
  const [row] = await db<{ n: number }[]>`
    SELECT count(*)::int AS n FROM kl_app_records r
    WHERE r.org_id = ${orgId}
      AND r.kind = 'requirements'
      AND r.data->'archived' IS NULL
      AND (r.lock_id IS NULL OR (
        NOT EXISTS (SELECT 1 FROM kl_supersessions s WHERE s.lock_id = r.lock_id)
        AND NOT EXISTS (SELECT 1 FROM kl_retirements x WHERE x.lock_id = r.lock_id AND x.restored_at IS NULL)
      ))`;
  if ((row?.n ?? 0) >= limits.activeRecords) {
    throw new AppError(
      `${PLANS[org.plan].name} includes up to ${limits.activeRecords} active records. Archive an unused draft or upgrade on the Billing page for unlimited records.`,
      402,
      "plan_limit"
    );
  }
}

export async function assertCanCreateApiKey(orgId: string): Promise<void> {
  const org = await assertOrgActive(orgId);
  const limits = effectiveLimits(org.plan, org.customLimits, org.overageCapCredits);
  const db = await appDb();
  const [row] = await db<{ n: number }[]>`SELECT count(*)::int AS n FROM kl_api_keys WHERE org_id = ${orgId} AND revoked_at IS NULL`;
  if ((row?.n ?? 0) >= limits.apiKeys) {
    throw new AppError(
      `${PLANS[org.plan].name} includes up to ${limits.apiKeys} active API key${limits.apiKeys === 1 ? "" : "s"}. Revoke one or upgrade on the Billing page.`,
      402,
      "plan_limit"
    );
  }
}

export async function assertCanRequirePasskeys(orgId: string): Promise<void> {
  const org = await assertOrgActive(orgId);
  const limits = effectiveLimits(org.plan, org.customLimits, org.overageCapCredits);
  if (!limits.requirePasskeysFeature) {
    throw new AppError(
      "Requiring passkeys for every sign-off is available on Team and Business plans. Individuals can still add and sign with a passkey on their Profile page.",
      402,
      "plan_limit"
    );
  }
}

export async function assertJiraAutoCheckAllowed(orgId: string): Promise<void> {
  const org = await assertOrgActive(orgId);
  const limits = effectiveLimits(org.plan, org.customLimits, org.overageCapCredits);
  if (!limits.jiraAutoCheck) {
    throw new AppError(
      "Automatic Jira webhook checks are available on paid plans. You can still check Jira issues manually during your free trial.",
      402,
      "plan_limit"
    );
  }
  const hourKey = new Date().toISOString().slice(0, 13);
  const count = await postgresStore.incrementUsage(`jira-auto:${orgId}:${hourKey}`, 1);
  if (count > limits.jiraAutoCheckHourlyLimit) {
    throw new AppError(
      `Automatic Jira checks reached this plan's hourly limit (${limits.jiraAutoCheckHourlyLimit}/hour). Manual checks remain available.`,
      429,
      "rate_limited"
    );
  }
}

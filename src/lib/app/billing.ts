import Stripe from "stripe";
import { appUrl } from "@/lib/mode";
import type { AppUser } from "./auth";
import { appDb } from "./db";
import { noticeEmail, sendEmail } from "./email";
import { getOrgBilling } from "./entitlements";
import { AppError, assertOrgOpen, audit, longDate } from "./orgs";
import {
  effectiveLimits,
  isCurrency,
  isPaidPlanId,
  PAID_PLANS,
  pastDueGraceEndsAt,
  PLANS,
  type BillingStatus,
  type Currency,
  type PaidPlanId,
} from "./plans";

/**
 * Stripe Hosted Checkout, Customer Portal, Billing Meter overage sync, webhook state transitions,
 * and daily trial lifecycle notifications.
 */

let cachedStripe: Stripe | null = null;

function getStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) throw new AppError("Billing isn't configured yet. Contact us to upgrade.", 503);
  if (!cachedStripe) {
    cachedStripe = new Stripe(key);
  }
  return cachedStripe;
}

export function stripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY?.trim());
}

const METER_EVENT_NAME = () => process.env.STRIPE_METER_EVENT_NAME?.trim() || "kl_ai_credits";

function priceEnvKey(plan: PaidPlanId, currency: Currency, overage = false): string {
  return `STRIPE_${overage ? "OVERAGE_" : ""}PRICE_${plan.toUpperCase()}_${currency.toUpperCase()}`;
}

export function stripePriceIds(plan: PaidPlanId, currency: Currency): { basePriceId: string; overagePriceId?: string } {
  const baseKey = priceEnvKey(plan, currency, false);
  const overageKey = priceEnvKey(plan, currency, true);
  const basePriceId = process.env[baseKey]?.trim() || "";
  const overagePriceId = process.env[overageKey]?.trim() || undefined;
  if (!basePriceId) {
    throw new AppError(`Stripe price isn't configured for ${PLANS[plan].name} (${currency.toUpperCase()}). Set ${baseKey}.`, 503);
  }
  return { basePriceId, overagePriceId };
}

/** Reverse-maps a Stripe Price ID back to our internal (plan, currency) so Stripe Customer Portal plan switches stay in sync. */
export function planFromStripePriceId(priceId: string): { plan: PaidPlanId; currency: Currency } | null {
  for (const plan of PAID_PLANS) {
    for (const currency of ["gbp", "usd"] as const) {
      const base = process.env[priceEnvKey(plan, currency, false)]?.trim();
      const overage = process.env[priceEnvKey(plan, currency, true)]?.trim();
      if (priceId && (priceId === base || priceId === overage)) {
        return { plan, currency };
      }
    }
  }
  return null;
}

async function requireOwner(orgId: string, user: AppUser): Promise<void> {
  const db = await appDb();
  const [m] = await db<{ role: string }[]>`SELECT role FROM kl_members WHERE org_id = ${orgId} AND user_id = ${user.id}`;
  if (m?.role !== "owner") throw new AppError("Only owners can manage billing.", 403);
}

// ---------- Checkout, Portal & Overage Cap ----------

async function ensureStripeCustomer(orgId: string, orgName: string, email: string): Promise<string> {
  const existing = await getOrgBilling(orgId);
  if (existing?.stripeCustomerId) return existing.stripeCustomerId;
  const stripe = getStripe();
  const customer = await stripe.customers.create({
    name: orgName,
    email,
    metadata: { orgId },
  });
  const db = await appDb();
  await db`UPDATE kl_organisations SET stripe_customer_id = ${customer.id} WHERE id = ${orgId} AND stripe_customer_id IS NULL`;
  return customer.id;
}

/** Creates a Stripe Hosted Checkout session with flat tier price + graduated metered overage price. */
export async function createCheckoutSession(
  orgId: string,
  actor: AppUser,
  planRaw: unknown,
  currencyRaw: unknown
): Promise<string> {
  await requireOwner(orgId, actor);
  await assertOrgOpen(orgId);
  if (!isPaidPlanId(planRaw)) throw new AppError("Choose Starter, Team or Business.");
  const currency: Currency = isCurrency(currencyRaw) ? currencyRaw : "gbp";
  const org = await getOrgBilling(orgId);
  if (!org) throw new AppError("Organisation not found.", 404);
  if (org.stripeSubscriptionId && (org.billingStatus === "active" || org.billingStatus === "past_due")) {
    throw new AppError("You already have a subscription. Use Manage billing to switch plans or update your card.");
  }

  const { basePriceId, overagePriceId } = stripePriceIds(planRaw, currency);
  const customerId = await ensureStripeCustomer(orgId, org.orgName, actor.email);
  const stripe = getStripe();
  // Our own status can lag behind Stripe (a webhook still on its way), so ask Stripe too: a second
  // subscription would charge the organisation twice.
  const existingSubs = await stripe.subscriptions.list({ customer: customerId, status: "all", limit: 20 });
  if (existingSubs.data.some((s) => LIVE_STRIPE_STATUSES.has(s.status))) {
    throw new AppError("You already have a subscription. Use Manage billing to switch plans or update your card.");
  }
  const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = [
    { price: basePriceId, quantity: 1 },
    ...(overagePriceId ? [{ price: overagePriceId }] : []),
  ];

  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer: customerId,
    client_reference_id: orgId,
    line_items: lineItems,
    allow_promotion_codes: true,
    billing_address_collection: "auto",
    tax_id_collection: { enabled: true },
    ...(process.env.STRIPE_TAX_ENABLED === "1" ? { automatic_tax: { enabled: true } } : {}),
    metadata: { orgId, plan: planRaw, currency },
    subscription_data: {
      metadata: { orgId, plan: planRaw, currency },
    },
    success_url: `${appUrl()}/app/billing?upgraded=1`,
    cancel_url: `${appUrl()}/app/billing?canceled=1`,
  });
  if (!session.url) throw new AppError("Stripe didn't return a checkout link. Try again.", 502);
  await audit(orgId, actor, "billing.checkout_started", planRaw, { currency });
  return session.url;
}

/** Opens Stripe's hosted Customer Portal for invoices, card updates, plan changes and cancellations. */
export async function createBillingPortalSession(orgId: string, actor: AppUser): Promise<string> {
  await requireOwner(orgId, actor);
  const org = await getOrgBilling(orgId);
  if (!org?.stripeCustomerId) throw new AppError("No billing profile yet. Choose a plan to start a subscription.");
  const stripe = getStripe();
  const portal = await stripe.billingPortal.sessions.create({
    customer: org.stripeCustomerId,
    return_url: `${appUrl()}/app/billing`,
  });
  return portal.url;
}

/** Owners configure their monthly overage safety cap (0 = hard stop at 100% included credits). */
export async function updateOverageCap(orgId: string, actor: AppUser, capRaw: unknown): Promise<number> {
  await requireOwner(orgId, actor);
  await assertOrgOpen(orgId);
  const org = await getOrgBilling(orgId);
  if (!org) throw new AppError("Organisation not found.", 404);
  const limits = effectiveLimits(org.plan, org.customLimits, org.overageCapCredits);
  if (limits.maxOverageCap <= 0) {
    throw new AppError("Overage caps apply to paid plans.");
  }
  const parsed = Number(capRaw);
  if (!Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed < 0) {
    throw new AppError("Enter a whole number of credits (0 for a hard stop at your included allowance).");
  }
  if (parsed > limits.maxOverageCap) {
    throw new AppError(`The maximum overage cap on ${PLANS[org.plan].name} is ${limits.maxOverageCap.toLocaleString("en-GB")} credits.`);
  }
  const db = await appDb();
  await db`UPDATE kl_organisations SET overage_cap_credits = ${parsed} WHERE id = ${orgId}`;
  await audit(orgId, actor, "billing.overage_cap_updated", undefined, { overageCapCredits: parsed });
  return parsed;
}

// ---------- Metered overage flush & closure cancellation ----------

/**
 * Reports unreported hourly AI credits from Postgres to Stripe Billing Meters (idempotently).
 * Run daily via /api/cron/daily and immediately before subscription cancellation on org closure.
 */
export async function reportUnreportedUsageToStripe(opts: { orgId?: string } = {}): Promise<number> {
  if (!stripeConfigured()) return 0;
  const stripe = getStripe();
  const eventName = METER_EVENT_NAME();
  const db = await appDb();
  const rows = opts.orgId
    ? await db<{ orgId: string; hourKey: string; credits: number; reportedCredits: number; customerId: string }[]>`
        SELECT u.org_id AS "orgId", u.hour_key AS "hourKey", u.credits, u.reported_credits AS "reportedCredits",
               o.stripe_customer_id AS "customerId"
        FROM kl_ai_usage_hourly u
        JOIN kl_organisations o ON o.id = u.org_id
        WHERE u.org_id = ${opts.orgId}
          AND u.credits > u.reported_credits
          AND o.stripe_customer_id IS NOT NULL
          AND o.billing_status IN ('active', 'past_due')
        ORDER BY u.hour_key ASC
        LIMIT 500`
    : await db<{ orgId: string; hourKey: string; credits: number; reportedCredits: number; customerId: string }[]>`
        SELECT u.org_id AS "orgId", u.hour_key AS "hourKey", u.credits, u.reported_credits AS "reportedCredits",
               o.stripe_customer_id AS "customerId"
        FROM kl_ai_usage_hourly u
        JOIN kl_organisations o ON o.id = u.org_id
        WHERE u.credits > u.reported_credits
          AND o.stripe_customer_id IS NOT NULL
          AND o.billing_status IN ('active', 'past_due')
        ORDER BY u.hour_key ASC
        LIMIT 500`;

  let reportedEvents = 0;
  for (const row of rows) {
    const delta = row.credits - row.reportedCredits;
    if (delta <= 0) continue;
    const hourDate = new Date(`${row.hourKey}:00:00Z`);
    const nowSec = Math.floor(Date.now() / 1000);
    // Stripe accepts timestamps up to 35 days old and <= 5 min in the future.
    const ts = Number.isNaN(hourDate.getTime()) ? nowSec : Math.min(Math.floor(hourDate.getTime() / 1000), nowSec);
    try {
      await stripe.billing.meterEvents.create({
        event_name: eventName,
        payload: { stripe_customer_id: row.customerId, value: String(delta) },
        timestamp: ts,
        identifier: `kl:${row.orgId}:${row.hourKey}:${row.credits}`,
      });
      await db`
        UPDATE kl_ai_usage_hourly
        SET reported_credits = ${row.credits}
        WHERE org_id = ${row.orgId} AND hour_key = ${row.hourKey} AND reported_credits = ${row.reportedCredits}`;
      reportedEvents++;
    } catch (err) {
      console.error("[knowledge-lock] stripe meter flush failed", row.orgId, row.hourKey, (err as Error).message);
    }
  }
  return reportedEvents;
}

/** Called when an owner starts closing an organisation so they are never billed again during the 30-day grace period. */
export async function cancelOrgSubscriptionOnClosure(orgId: string): Promise<void> {
  if (!stripeConfigured()) return;
  const org = await getOrgBilling(orgId);
  if (!org?.stripeSubscriptionId) return;
  try {
    await reportUnreportedUsageToStripe({ orgId });
    const stripe = getStripe();
    await stripe.subscriptions.cancel(org.stripeSubscriptionId, { invoice_now: true });
    const db = await appDb();
    await db`UPDATE kl_organisations SET billing_status = 'canceled' WHERE id = ${orgId}`;
  } catch (err) {
    // Already canceled in Stripe is fine; log anything else without blocking closure.
    console.warn("[knowledge-lock] cancel subscription on closure", orgId, (err as Error).message);
  }
}

// ---------- Stripe Webhook handling ----------

/**
 * Our billing status for a Stripe subscription status, or null when it should change nothing:
 * an incomplete subscription hasn't been paid for yet (3-D Secure, delayed payment methods), and one
 * that expired incomplete never started, so neither should end a trial or a working plan.
 */
function mapStripeStatus(status: Stripe.Subscription.Status): BillingStatus | null {
  if (status === "active") return "active";
  if (status === "trialing") return "trialing";
  if (status === "past_due" || status === "unpaid") return "past_due";
  if (status === "incomplete" || status === "incomplete_expired") return null;
  return "canceled";
}

/** Subscription statuses that are still billing (or about to). */
const LIVE_STRIPE_STATUSES = new Set<string>(["active", "trialing", "past_due", "unpaid"]);

function subscriptionPeriod(sub: Stripe.Subscription): { start: Date | null; end: Date | null } {
  const item = sub.items?.data?.[0];
  const raw = sub as unknown as { current_period_start?: number; current_period_end?: number };
  const startSec = item?.current_period_start ?? raw.current_period_start;
  const endSec = item?.current_period_end ?? raw.current_period_end;
  return {
    start: typeof startSec === "number" ? new Date(startSec * 1000) : null,
    end: typeof endSec === "number" ? new Date(endSec * 1000) : null,
  };
}

function resolvePlanFromSubscription(sub: Stripe.Subscription): { plan: PaidPlanId | null; currency: Currency | null } {
  for (const item of sub.items?.data ?? []) {
    const priceId = typeof item.price === "string" ? item.price : item.price?.id;
    if (priceId) {
      const mapped = planFromStripePriceId(priceId);
      if (mapped) return mapped;
    }
  }
  const metaPlan = sub.metadata?.plan;
  const metaCurr = sub.metadata?.currency || sub.currency;
  return {
    plan: isPaidPlanId(metaPlan) ? metaPlan : null,
    currency: isCurrency(metaCurr) ? metaCurr : null,
  };
}

async function emailOrgOwners(orgId: string, mail: ReturnType<typeof noticeEmail>) {
  const db = await appDb();
  const owners = await db<{ email: string }[]>`SELECT email FROM kl_members WHERE org_id = ${orgId} AND role = 'owner'`;
  for (const o of owners) {
    await sendEmail(o.email, mail.subject, mail.html, mail.text).catch((err) => console.error("[knowledge-lock] billing email", err));
  }
}

interface StripeOrg {
  id: string;
  name: string;
  plan: string;
  billingStatus: string;
  stripeSubscriptionId: string | null;
}

async function findOrgForStripe(orgIdHint?: string | null, customerId?: string | null, subscriptionId?: string | null) {
  const db = await appDb();
  const cols = db`id, name, plan, billing_status AS "billingStatus", stripe_subscription_id AS "stripeSubscriptionId"`;
  if (orgIdHint) {
    const [o] = await db<StripeOrg[]>`SELECT ${cols} FROM kl_organisations WHERE id = ${orgIdHint}`;
    if (o) return o;
  }
  if (subscriptionId) {
    const [o] = await db<StripeOrg[]>`SELECT ${cols} FROM kl_organisations WHERE stripe_subscription_id = ${subscriptionId}`;
    if (o) return o;
  }
  if (customerId) {
    const [o] = await db<StripeOrg[]>`SELECT ${cols} FROM kl_organisations WHERE stripe_customer_id = ${customerId}`;
    if (o) return o;
  }
  return null;
}

function idOf(ref: string | { id: string } | null | undefined): string | null {
  if (!ref) return null;
  return typeof ref === "string" ? ref : ref.id ?? null;
}

/** The subscription an invoice belongs to, if any. */
function invoiceSubscriptionId(inv: Stripe.Invoice): string | null {
  const fromParent = inv.parent?.subscription_details?.subscription;
  if (fromParent) return idOf(fromParent);
  const legacy = (inv as unknown as { subscription?: string | { id: string } | null }).subscription;
  return idOf(legacy ?? null);
}

type SyncOutcome =
  | { applied: false; org: StripeOrg | null; reason: string }
  | { applied: true; org: StripeOrg; from: string; to: BillingStatus | "unchanged"; ended: boolean };

/**
 * Brings an organisation's billing in line with a subscription as Stripe has it now.
 *
 * Every subscription, checkout and invoice event lands here and re-reads the subscription from Stripe, so
 * events that arrive late or out of order can't leave an organisation in an old state: whatever arrives
 * last applies the live status. A subscription other than the organisation's current one never changes
 * its status, so cancelling a duplicate subscription can't lock a workspace that is still paying.
 */
async function syncSubscription(
  stripe: Stripe,
  subscriptionId: string,
  opts: { orgIdHint?: string | null; resetUsageAlerts?: boolean } = {}
): Promise<SyncOutcome> {
  const sub = await stripe.subscriptions.retrieve(subscriptionId);
  const customerId = idOf(sub.customer as string | { id: string } | null);
  const org = await findOrgForStripe(sub.metadata?.orgId || opts.orgIdHint, customerId, sub.id);
  if (!org) return { applied: false, org: null, reason: "no organisation for this subscription" };
  if (org.billingStatus === "complimentary") return { applied: false, org, reason: "complimentary" };

  const db = await appDb();
  const status = mapStripeStatus(sub.status);
  const current = org.stripeSubscriptionId;
  const live = LIVE_STRIPE_STATUSES.has(sub.status);

  if (current && current !== sub.id) {
    const currentIsLive = org.billingStatus === "active" || org.billingStatus === "past_due";
    if (!live) return { applied: false, org, reason: "not the current subscription" };
    if (currentIsLive) {
      // Two live subscriptions for one organisation (two checkouts at once). Keep the current one and flag it.
      console.warn("[knowledge-lock] second live Stripe subscription", org.id, sub.id, "current", current);
      await audit(org.id, null, "billing.duplicate_subscription", org.name, { subscriptionId: sub.id, current });
      return { applied: false, org, reason: "duplicate live subscription" };
    }
    // The stored subscription has ended; this live one replaces it.
  }

  if (status === null) {
    // Not paid for yet: remember the customer, change nothing else.
    await db`
      UPDATE kl_organisations SET stripe_customer_id = coalesce(stripe_customer_id, ${customerId})
      WHERE id = ${org.id}`;
    return { applied: false, org, reason: `subscription ${sub.status}` };
  }

  if (status === "canceled") {
    if (current !== sub.id) return { applied: false, org, reason: "not the current subscription" };
    const rows = await db`
      UPDATE kl_organisations
      SET billing_status = 'canceled', stripe_subscription_id = NULL
      WHERE id = ${org.id} AND stripe_subscription_id = ${sub.id} AND billing_status <> 'complimentary'
      RETURNING id`;
    if (!rows.length) return { applied: false, org, reason: "not the current subscription" };
    return { applied: true, org, from: org.billingStatus, to: "canceled", ended: true };
  }

  const resolved = resolvePlanFromSubscription(sub);
  // A trial that upgrades without a recognisable price still leaves the trial plan.
  const plan = resolved.plan ?? (org.plan === "trial" ? "starter" : null);
  const { start, end } = subscriptionPeriod(sub);
  const resetAlerts = Boolean(opts.resetUsageAlerts);
  const rows = await db`
    UPDATE kl_organisations
    SET plan = coalesce(${plan}, plan),
        currency = coalesce(${resolved.currency}, currency),
        billing_status = ${status},
        stripe_customer_id = coalesce(${customerId}, stripe_customer_id),
        stripe_subscription_id = ${sub.id},
        current_period_start = coalesce(${start}, current_period_start, now()),
        current_period_end = coalesce(${end}, current_period_end),
        overage_cap_credits = CASE WHEN plan = 'trial' THEN NULL ELSE overage_cap_credits END,
        usage_alert_period = CASE WHEN ${resetAlerts} THEN NULL ELSE usage_alert_period END,
        usage_alert_level = CASE WHEN ${resetAlerts} THEN NULL ELSE usage_alert_level END
    WHERE id = ${org.id} AND billing_status <> 'complimentary'
    RETURNING id`;
  if (!rows.length) return { applied: false, org, reason: "complimentary" };
  if (org.billingStatus !== status || current !== sub.id) {
    await audit(org.id, null, status === "active" ? "billing.subscription_active" : "billing.subscription_updated", plan ?? org.plan, {
      status,
      stripeStatus: sub.status,
    });
  }
  return { applied: true, org, from: org.billingStatus, to: status, ended: false };
}

async function emailSubscriptionEnded(org: StripeOrg) {
  await audit(org.id, null, "billing.subscription_canceled", org.name);
  await emailOrgOwners(
    org.id,
    noticeEmail({
      orgName: org.name,
      subject: `${org.name}'s Knowledge Lock subscription has ended`,
      heading: "Your subscription has ended",
      lines: [
        `${org.name} is now read-only. Every locked record you created stays readable, cryptographically verifiable and exportable.`,
        "New drafts, AI reviews, Jira checks, API and MCP calls are paused until you restart a plan.",
      ],
      cta: "Open Billing",
      url: `${appUrl()}/app/billing`,
    })
  );
}

async function emailPaymentFailed(org: StripeOrg) {
  const db = await appDb();
  const [row] = await db<{ pastDueSince: Date | null }[]>`
    SELECT past_due_since AS "pastDueSince" FROM kl_organisations WHERE id = ${org.id}`;
  const graceEnds = pastDueGraceEndsAt({ billingStatus: "past_due", pastDueSince: row?.pastDueSince ?? null });
  const stillWorking = graceEnds && graceEnds.getTime() > Date.now();
  await audit(org.id, null, "billing.payment_failed", org.name);
  await emailOrgOwners(
    org.id,
    noticeEmail({
      orgName: org.name,
      subject: `Action needed: payment failed for ${org.name}`,
      heading: "Payment couldn't be collected",
      lines: stillWorking
        ? [
            `Stripe couldn't collect the latest invoice for ${org.name} on Knowledge Lock. It will try the card again over the next few days.`,
            `Everything keeps working until ${longDate(graceEnds)}. Update your payment method on the Billing page before then, or reviews, the API and integrations will pause. Locked records always stay readable.`,
          ]
        : [
            `Stripe couldn't collect the latest invoice for ${org.name} on Knowledge Lock.`,
            "Reviews, the API and integrations are paused until the payment goes through. Locked records stay readable. Update your payment method on the Billing page to carry on.",
          ],
      cta: "Update payment method",
      url: `${appUrl()}/app/billing`,
    })
  );
}

async function processStripeEvent(stripe: Stripe, event: Stripe.Event): Promise<void> {
  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    const subId = idOf(session.subscription as string | { id: string } | null);
    const orgIdHint = session.client_reference_id || session.metadata?.orgId;
    if (subId) {
      // The live subscription says whether it's paid: a checkout paid by a delayed method stays incomplete until it settles.
      await syncSubscription(stripe, subId, { orgIdHint, resetUsageAlerts: true });
    } else {
      const customerId = idOf(session.customer as string | { id: string } | null);
      const org = await findOrgForStripe(orgIdHint, customerId, null);
      if (org && customerId) {
        const db = await appDb();
        await db`UPDATE kl_organisations SET stripe_customer_id = coalesce(stripe_customer_id, ${customerId}) WHERE id = ${org.id}`;
      }
    }
  } else if (
    event.type === "customer.subscription.created" ||
    event.type === "customer.subscription.updated" ||
    event.type === "customer.subscription.deleted"
  ) {
    const sub = event.data.object as Stripe.Subscription;
    const outcome = await syncSubscription(stripe, sub.id, { orgIdHint: sub.metadata?.orgId });
    if (outcome.applied && outcome.ended) await emailSubscriptionEnded(outcome.org);
  } else if (event.type === "invoice.payment_failed") {
    const inv = event.data.object as Stripe.Invoice;
    const subId = invoiceSubscriptionId(inv);
    if (!subId) return;
    const outcome = await syncSubscription(stripe, subId);
    if (outcome.applied && outcome.to === "past_due") await emailPaymentFailed(outcome.org);
  } else if (event.type === "invoice.paid") {
    const inv = event.data.object as Stripe.Invoice;
    const subId = invoiceSubscriptionId(inv);
    if (!subId) return;
    await syncSubscription(stripe, subId, { resetUsageAlerts: true });
  }
}

export async function handleStripeWebhook(rawBody: string, signature: string | null): Promise<{ received: true; duplicate?: boolean }> {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!secret || !signature) throw new AppError("Webhook signature verification failed.", 400);
  const stripe = getStripe();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, secret);
  } catch {
    throw new AppError("Webhook signature verification failed.", 400);
  }

  const db = await appDb();
  const inserted = await db`
    INSERT INTO kl_stripe_events (event_id) VALUES (${event.id})
    ON CONFLICT (event_id) DO NOTHING RETURNING event_id`;
  if (!inserted.length) return { received: true, duplicate: true };

  try {
    await processStripeEvent(stripe, event);
  } catch (err) {
    // Forget the event so Stripe's retry processes it again instead of being skipped as a duplicate.
    await db`DELETE FROM kl_stripe_events WHERE event_id = ${event.id}`.catch((e) =>
      console.error("[knowledge-lock] couldn't release Stripe event for retry", event.id, e)
    );
    throw err;
  }

  return { received: true };
}

// ---------- Daily trial lifecycle reminders & expiry ----------

/**
 * Sends Day 10 (4 days left) and Day 13 (1 day left) reminders, and flips expired trials to read-only.
 * Run once a day by /api/cron/daily.
 */
export async function processTrialLifecycle(now = new Date()): Promise<{ reminded: number; expired: number }> {
  const db = await appDb();
  let reminded = 0;
  let expired = 0;

  // 1. Day 10 reminder (<= 4 days left, > 1 day left)
  const day10 = await db<{ id: string; name: string; trialEndsAt: Date }[]>`
    SELECT id, name, trial_ends_at AS "trialEndsAt"
    FROM kl_organisations
    WHERE plan = 'trial' AND billing_status = 'trialing' AND closing_at IS NULL
      AND trial_ends_at IS NOT NULL AND trial_reminded_day10_at IS NULL
      AND trial_ends_at <= ${now}::timestamptz + interval '4 days'
      AND trial_ends_at > ${now}::timestamptz + interval '1 day'`;
  for (const org of day10) {
    const claimed = await db`
      UPDATE kl_organisations SET trial_reminded_day10_at = now()
      WHERE id = ${org.id} AND trial_reminded_day10_at IS NULL RETURNING id`;
    if (!claimed.length) continue;
    await emailOrgOwners(
      org.id,
      noticeEmail({
        orgName: org.name,
        subject: `Your Knowledge Lock trial ends on ${longDate(org.trialEndsAt)}`,
        heading: `4 days left in ${org.name}'s free trial`,
        lines: [
          `Your 14-day free trial for ${org.name} ends on ${longDate(org.trialEndsAt)}.`,
          "Upgrade on the Billing page to keep reviewing records and running agent checks without interruption. Your locked records always remain readable and verifiable.",
        ],
        cta: "Choose a plan",
        url: `${appUrl()}/app/billing`,
      })
    );
    reminded++;
  }

  // 2. Day 13 reminder (<= 1 day left, not yet expired)
  const day13 = await db<{ id: string; name: string; trialEndsAt: Date }[]>`
    SELECT id, name, trial_ends_at AS "trialEndsAt"
    FROM kl_organisations
    WHERE plan = 'trial' AND billing_status = 'trialing' AND closing_at IS NULL
      AND trial_ends_at IS NOT NULL AND trial_reminded_day13_at IS NULL
      AND trial_ends_at <= ${now}::timestamptz + interval '1 day'
      AND trial_ends_at > ${now}::timestamptz`;
  for (const org of day13) {
    const claimed = await db`
      UPDATE kl_organisations SET trial_reminded_day13_at = now()
      WHERE id = ${org.id} AND trial_reminded_day13_at IS NULL RETURNING id`;
    if (!claimed.length) continue;
    await emailOrgOwners(
      org.id,
      noticeEmail({
        orgName: org.name,
        subject: `Last day of ${org.name}'s Knowledge Lock trial`,
        heading: "Your free trial ends tomorrow",
        lines: [
          `${org.name}'s free trial ends on ${longDate(org.trialEndsAt)}.`,
          "After that, the workspace becomes read-only — locked records stay verifiable and exportable, while new drafts, AI reviews and API calls pause until you pick a plan.",
        ],
        cta: "Upgrade now",
        url: `${appUrl()}/app/billing`,
      })
    );
    reminded++;
  }

  // 3. Expire finished trials
  const due = await db<{ id: string; name: string }[]>`
    SELECT id, name
    FROM kl_organisations
    WHERE plan = 'trial' AND billing_status = 'trialing' AND closing_at IS NULL
      AND trial_ends_at IS NOT NULL AND trial_ends_at <= ${now}::timestamptz`;
  for (const org of due) {
    const updated = await db`
      UPDATE kl_organisations
      SET billing_status = 'expired', trial_expired_emailed_at = now()
      WHERE id = ${org.id} AND billing_status = 'trialing' RETURNING id`;
    if (!updated.length) continue;
    await audit(org.id, null, "billing.trial_expired", org.name);
    await emailOrgOwners(
      org.id,
      noticeEmail({
        orgName: org.name,
        subject: `${org.name}'s Knowledge Lock free trial has ended`,
        heading: "Your 14-day free trial has ended",
        lines: [
          `${org.name} is now read-only. Every locked record you created stays readable, cryptographically verifiable and exportable.`,
          "Pick a plan any time on the Billing page to resume reviews, sign-offs, Jira checks, API and MCP access.",
        ],
        cta: "Pick a plan",
        url: `${appUrl()}/app/billing`,
      })
    );
    expired++;
  }

  return { reminded, expired };
}

import test from "node:test";
import assert from "node:assert/strict";
import {
  checkBillingWritable,
  currencyFromTimeZone,
  detectCurrencyFromHeaders,
  detectCurrencyWithSource,
  effectiveLimits,
  estimateAiCostUsd,
  formatMoney,
  PLANS,
  trialDaysLeft,
} from "../src/lib/app/plans";
import {
  checkWorkEmail,
  extractRegistrableDomain,
  hashTrialClaim,
  isBlockedPersonalOrDisposable,
  parseWorkEmail,
} from "../src/lib/app/work-email";
import { planFromStripePriceId } from "../src/lib/app/billing";
import { verifyTurnstile } from "../src/lib/app/turnstile";
import {
  createKnowledgeLock,
  defaultCryptoProvider,
  verifyKnowledgeLock,
  type Attestation,
  type ConsensusPolicy,
  type KnowledgePayload,
} from "../src/lib/protocol";

// ---------- 1. Plans, overage safety caps & billing write checks ----------

test("effectiveLimits enforces trial hard stop and clamps paid overage caps", () => {
  const trial = effectiveLimits("trial", null, 500);
  assert.equal(trial.includedCredits, 45);
  assert.equal(trial.effectiveOverageCap, 0);
  assert.equal(trial.totalAllowedCredits, 45);
  assert.equal(trial.jiraAutoCheck, false);
  assert.equal(trial.activeRecords, 5);
  assert.equal(trial.members, 5);

  // Paid plan: default cap = 1x included
  const teamDefault = effectiveLimits("team", null, null);
  assert.equal(teamDefault.includedCredits, 1200);
  assert.equal(teamDefault.effectiveOverageCap, 1200);
  assert.equal(teamDefault.totalAllowedCredits, 2400);

  // Paid plan: owner sets cap to 0 (hard stop at 100%)
  const starterHardStop = effectiveLimits("starter", null, 0);
  assert.equal(starterHardStop.effectiveOverageCap, 0);
  assert.equal(starterHardStop.totalAllowedCredits, 300);

  // Paid plan: excessive cap is clamped to maxOverageCap
  const starterClamped = effectiveLimits("starter", null, 999_999);
  assert.equal(starterClamped.effectiveOverageCap, PLANS.starter.limits.maxOverageCap);
  assert.equal(starterClamped.totalAllowedCredits, 300 + PLANS.starter.limits.maxOverageCap);

  // Negative cap clamped to 0
  const neg = effectiveLimits("business", null, -50);
  assert.equal(neg.effectiveOverageCap, 0);
});

test("checkBillingWritable enforces trial expiry and lapsed read-only states", () => {
  const now = new Date("2026-12-16T12:00:00Z");
  const future = new Date("2026-12-20T12:00:00Z");
  const past = new Date("2026-12-15T12:00:00Z");

  assert.deepEqual(checkBillingWritable({ plan: "trial", billingStatus: "trialing", trialEndsAt: future }, now), {
    writable: true,
  });
  assert.deepEqual(checkBillingWritable({ plan: "trial", billingStatus: "trialing", trialEndsAt: past }, now), {
    writable: false,
    reason: "trial_expired",
  });
  assert.deepEqual(checkBillingWritable({ plan: "trial", billingStatus: "expired", trialEndsAt: past }, now), {
    writable: false,
    reason: "trial_expired",
  });
  assert.deepEqual(checkBillingWritable({ plan: "starter", billingStatus: "active", trialEndsAt: null }, now), {
    writable: true,
  });
  assert.deepEqual(checkBillingWritable({ plan: "starter", billingStatus: "canceled", trialEndsAt: null }, now), {
    writable: false,
    reason: "plan_inactive",
  });
  assert.deepEqual(checkBillingWritable({ plan: "starter", billingStatus: "past_due", trialEndsAt: null }, now), {
    writable: false,
    reason: "plan_inactive",
  });
  assert.deepEqual(checkBillingWritable({ plan: "complimentary", billingStatus: "complimentary", trialEndsAt: null }, now), {
    writable: true,
  });
  // A failed payment keeps working for the grace period (default 14 days) while Stripe retries.
  const failedDaysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);
  assert.deepEqual(
    checkBillingWritable({ plan: "team", billingStatus: "past_due", trialEndsAt: null, pastDueSince: failedDaysAgo(3) }, now),
    { writable: true }
  );
  assert.deepEqual(
    checkBillingWritable({ plan: "team", billingStatus: "past_due", trialEndsAt: null, pastDueSince: failedDaysAgo(15) }, now),
    { writable: false, reason: "plan_inactive" }
  );
  process.env.KL_PAST_DUE_GRACE_DAYS = "0";
  assert.deepEqual(
    checkBillingWritable({ plan: "team", billingStatus: "past_due", trialEndsAt: null, pastDueSince: failedDaysAgo(0.01) }, now),
    { writable: false, reason: "plan_inactive" }
  );
  delete process.env.KL_PAST_DUE_GRACE_DAYS;
  assert.equal(trialDaysLeft(future, now), 4);
  assert.equal(trialDaysLeft(past, now), 0);
});

test("formatMoney and estimateAiCostUsd format dual currencies and token cost accurately", () => {
  assert.equal(formatMoney(59, "gbp"), "£59");
  assert.equal(formatMoney(79, "usd"), "$79");
  assert.equal(formatMoney(9.5, "gbp"), "£9.50");
  // 1M input ($3) + 1M output ($15) = $18
  assert.equal(estimateAiCostUsd(1_000_000, 1_000_000), 18);
});

test("detectCurrencyFromHeaders picks GBP for UK and USD for US/international with Accept-Language fallback", () => {
  const hdr = (map: Record<string, string>) => ({
    get: (k: string) => map[k.toLowerCase()] ?? null,
  });
  assert.equal(detectCurrencyFromHeaders(hdr({ "x-vercel-ip-country": "GB" })), "gbp");
  assert.equal(detectCurrencyFromHeaders(hdr({ "x-vercel-ip-country": "JE" })), "gbp");
  assert.equal(detectCurrencyFromHeaders(hdr({ "x-vercel-ip-country": "US" })), "usd");
  assert.equal(detectCurrencyFromHeaders(hdr({ "x-vercel-ip-country": "DE" })), "usd");
  assert.equal(detectCurrencyFromHeaders(hdr({ "cf-ipcountry": "AU" })), "usd");
  // Local dev / missing geo header falls back to Accept-Language, then gbp
  assert.equal(detectCurrencyFromHeaders(hdr({ "accept-language": "en-GB,en;q=0.9" })), "gbp");
  assert.equal(detectCurrencyFromHeaders(hdr({ "accept-language": "en-US,en;q=0.9" })), "usd");
  assert.equal(detectCurrencyFromHeaders(hdr({})), "gbp");
  assert.deepEqual(detectCurrencyWithSource(hdr({ "x-vercel-ip-country": "US" })), { currency: "usd", fromGeo: true });
  assert.deepEqual(detectCurrencyWithSource(hdr({ "accept-language": "en-GB" })), { currency: "gbp", fromGeo: false });
  assert.equal(currencyFromTimeZone("America/Panama"), "usd");
  assert.equal(currencyFromTimeZone("America/New_York"), "usd");
  assert.equal(currencyFromTimeZone("Europe/London"), "gbp");
});

// ---------- 2. Work-email anti-abuse & trial-claim hashing ----------

test("extractRegistrableDomain normalises subdomains and multi-part public suffixes", () => {
  assert.equal(extractRegistrableDomain("sub.haldenbank.co.uk"), "haldenbank.co.uk");
  assert.equal(extractRegistrableDomain("dept.service.gov.uk"), "service.gov.uk");
  assert.equal(extractRegistrableDomain("uk.acme.com"), "acme.com");
  assert.equal(extractRegistrableDomain("acme.com"), "acme.com");
  assert.equal(extractRegistrableDomain("a.b.company.com.au"), "company.com.au");
});

test("parseWorkEmail strips +aliases and collapses subdomains into canonical identity", () => {
  const a = parseWorkEmail("Alice+trial1@uk.HaldenBank.co.uk");
  const b = parseWorkEmail("alice+trial2@haldenbank.co.uk");
  assert.equal(a.canonical, "alice@haldenbank.co.uk");
  assert.equal(a.canonical, b.canonical);
  assert.equal(a.registrableDomain, "haldenbank.co.uk");
  assert.equal(b.registrableDomain, "haldenbank.co.uk");
});

test("work-email validation rejects consumer webmail and disposable providers, accepts real work domains", async () => {
  assert.equal(isBlockedPersonalOrDisposable("gmail.com"), "consumer");
  assert.equal(isBlockedPersonalOrDisposable("outlook.co.uk"), "consumer");
  assert.equal(isBlockedPersonalOrDisposable("proton.me"), "consumer");
  assert.equal(isBlockedPersonalOrDisposable("mailinator.com"), "disposable");
  assert.equal(isBlockedPersonalOrDisposable("privaterelay.appleid.com"), "disposable");
  assert.equal(isBlockedPersonalOrDisposable("haldenbank.co.uk"), null);

  await assert.rejects(() => checkWorkEmail("jane@gmail.com", { skipMx: true }), /work email/i);
  await assert.rejects(() => checkWorkEmail("bot@yopmail.com", { skipMx: true }), /disposable/i);

  const ok = await checkWorkEmail("jane.smith+pilot@sub.haldenbank.co.uk", { skipMx: true });
  assert.equal(ok.email, "jane.smith+pilot@sub.haldenbank.co.uk");
  assert.equal(ok.registrableDomain, "haldenbank.co.uk");
});

test("hashTrialClaim produces deterministic keyed SHA-256 hex with zero raw PII", () => {
  const h1 = hashTrialClaim("domain", "HaldenBank.co.uk");
  const h2 = hashTrialClaim("domain", "haldenbank.co.uk");
  const h3 = hashTrialClaim("email", "alice@haldenbank.co.uk");
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
  assert.match(h1, /^[0-9a-f]{64}$/);
  assert.ok(!h1.includes("haldenbank"));
});

// ---------- 3. Stripe reverse price mapping & Turnstile ----------

test("planFromStripePriceId maps configured base and overage prices back to plan & currency", () => {
  process.env.STRIPE_PRICE_TEAM_GBP = "price_test_team_gbp";
  process.env.STRIPE_OVERAGE_PRICE_BUSINESS_USD = "price_test_biz_overage_usd";
  try {
    assert.deepEqual(planFromStripePriceId("price_test_team_gbp"), { plan: "team", currency: "gbp" });
    assert.deepEqual(planFromStripePriceId("price_test_biz_overage_usd"), { plan: "business", currency: "usd" });
    assert.equal(planFromStripePriceId("price_unknown"), null);
  } finally {
    delete process.env.STRIPE_PRICE_TEAM_GBP;
    delete process.env.STRIPE_OVERAGE_PRICE_BUSINESS_USD;
  }
});

test("verifyTurnstile skips when unconfigured and rejects empty token when configured", async () => {
  const prev = process.env.TURNSTILE_SECRET_KEY;
  delete process.env.TURNSTILE_SECRET_KEY;
  await verifyTurnstile("", "127.0.0.1");

  process.env.TURNSTILE_SECRET_KEY = "test-secret";
  try {
    await assert.rejects(() => verifyTurnstile("", "127.0.0.1"), /human verification/i);
  } finally {
    if (prev) process.env.TURNSTILE_SECRET_KEY = prev;
    else delete process.env.TURNSTILE_SECRET_KEY;
  }
});

// ---------- 4. Cryptographic lock & tamper-resistance invariants ----------

test("Knowledge Lock protocol signs, verifies and detects single-character tampering", async () => {
  const payload: KnowledgePayload = {
    schemaVersion: "1.0.0",
    title: "Complaints Assistant Requirements",
    domain: "org_test.requirements",
    claims: [{ id: "R1", statement: "The assistant must not offer compensation directly." }],
  };
  const policy: ConsensusPolicy = {
    policyId: "test-policy-v1",
    name: "Test Policy",
    modelRules: { minDistinctModels: 2, minDistinctProviders: 2, maxModelRejections: 0 },
    humanRules: { required: true, minApprovals: 1, allowVeto: true },
    cryptoRules: { hashAlgorithm: "SHA-256", requireSignedAttestations: false },
  };
  const attestations: Attestation[] = [
    { attestorType: "model", attestationId: "m1", attestorId: "claude", provider: "anthropic", timestamp: Date.now(), decision: "APPROVE", metrics: {} },
    { attestorType: "model", attestationId: "m2", attestorId: "gpt", provider: "openai", timestamp: Date.now(), decision: "APPROVE", metrics: {} },
    { attestorType: "human", attestationId: "h1", attestorId: "Alice", role: "user:1", timestamp: Date.now(), decision: "APPROVE", metrics: {} },
  ];
  const kp = await defaultCryptoProvider.generateKeyPair();
  const block = await createKnowledgeLock({
    payload,
    attestations,
    policy,
    authorityPrivateKey: kp.privateKey,
    authorityPublicKey: kp.publicKey,
  });

  const valid = await verifyKnowledgeLock(block);
  assert.equal(valid.valid, true);

  const tampered = structuredClone(block);
  tampered.payload.claims[0].statement += ".";
  const bad = await verifyKnowledgeLock(tampered);
  assert.equal(bad.valid, false);
  assert.equal(bad.tamperDetected, true);
});

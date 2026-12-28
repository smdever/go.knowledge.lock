import type { TransactionSql } from "postgres";
import { createHmac } from "node:crypto";
import { resolveMx } from "node:dns/promises";
import { postgresStore } from "@/lib/demo/store/postgres";
import { appUrl } from "@/lib/mode";
import { appDb } from "./db";
import { noticeEmail, sendEmail } from "./email";
import { AppError, checkEmail, isAdmin } from "./orgs";

/**
 * Work-email verification and anti-abuse for 14-day no-card trials:
 *  - Blocks consumer webmail and disposable/burner email providers
 *  - Verifies the domain has valid MX records via built-in Node DNS
 *  - Normalises +aliases and registrable domains (eTLD+1)
 *  - Tracks one free trial per work domain and canonical email via keyed SHA-256 hashes (zero PII)
 */

const CONSUMER_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "outlook.com",
  "outlook.co.uk",
  "hotmail.com",
  "hotmail.co.uk",
  "hotmail.fr",
  "hotmail.de",
  "hotmail.es",
  "hotmail.it",
  "live.com",
  "live.co.uk",
  "msn.com",
  "yahoo.com",
  "yahoo.co.uk",
  "yahoo.fr",
  "yahoo.de",
  "yahoo.ca",
  "yahoo.com.au",
  "yahoo.co.in",
  "ymail.com",
  "rocketmail.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "proton.me",
  "protonmail.com",
  "protonmail.ch",
  "pm.me",
  "aol.com",
  "aol.co.uk",
  "fastmail.com",
  "fastmail.fm",
  "fastmail.co.uk",
  "gmx.com",
  "gmx.co.uk",
  "gmx.de",
  "gmx.net",
  "mail.com",
  "email.com",
  "zoho.com",
  "zohomail.com",
  "yandex.com",
  "yandex.ru",
  "tutanota.com",
  "tutanota.de",
  "tuta.io",
  "tuta.com",
  "hey.com",
  "btinternet.com",
  "btopenworld.com",
  "sky.com",
  "virginmedia.com",
  "talktalk.net",
  "ntlworld.com",
  "blueyonder.co.uk",
  "plus.com",
  "comcast.net",
  "verizon.net",
  "att.net",
  "sbcglobal.net",
  "cox.net",
  "charter.net",
  "earthlink.net",
  "bellsouth.net",
  "web.de",
  "t-online.de",
  "orange.fr",
  "wanadoo.fr",
  "free.fr",
  "laposte.net",
  "libero.it",
  "virgilio.it",
  "qq.com",
  "163.com",
  "126.com",
  "sina.com",
  "naver.com",
  "daum.net",
  "rediffmail.com",
  "mail.ru",
  "inbox.ru",
  "list.ru",
  "bk.ru",
]);

const DISPOSABLE_DOMAINS = new Set([
  "mailinator.com",
  "mailinator2.com",
  "guerrillamail.com",
  "guerrillamail.net",
  "guerrillamail.org",
  "guerrillamail.biz",
  "guerrillamail.de",
  "guerrillamailblock.com",
  "sharklasers.com",
  "grr.la",
  "pokemail.net",
  "spam4.me",
  "10minutemail.com",
  "10minutemail.net",
  "10minutemail.org",
  "10minemail.com",
  "tempmail.com",
  "temp-mail.org",
  "temp-mail.io",
  "temp-mail.ru",
  "tempmailo.com",
  "tmpmail.org",
  "tmpmail.net",
  "yopmail.com",
  "yopmail.fr",
  "yopmail.net",
  "throwaway.email",
  "throwawaymail.com",
  "maildrop.cc",
  "getnada.com",
  "nada.email",
  "trashmail.com",
  "trashmail.net",
  "trashmail.org",
  "trashmail.me",
  "fakeinbox.com",
  "dispostable.com",
  "mohmal.com",
  "getairmail.com",
  "mintemail.com",
  "mailnesia.com",
  "burnermail.io",
  "emailondeck.com",
  "mytemp.email",
  "tempail.com",
  "tempr.email",
  "dropmail.me",
  "harakirimail.com",
  "inboxbear.com",
  "jetable.org",
  "meltmail.com",
  "spamgourmet.com",
  "mailcatch.com",
  "mailnull.com",
  "moakt.com",
  "moakt.ws",
  "33mail.com",
  "anonaddy.com",
  "anonaddy.me",
  "addy.io",
  "simplelogin.com",
  "simplelogin.co",
  "simplelogin.fr",
  "slmail.me",
  "passmail.net",
  "passinbox.com",
  "duck.com",
  "relay.firefox.com",
  "mozmail.com",
  "privaterelay.appleid.com",
  "mailsac.com",
  "mailtrap.io",
  "inboxkitten.com",
  "crazymailing.com",
  "tempmailaddress.com",
  "disposablemail.com",
  "minuteinbox.com",
  "emailfake.com",
  "generator.email",
  "fakemail.net",
  "mail-temporaire.fr",
  "example.com",
  "example.org",
  "example.net",
  "test.com",
  "invalid",
  "localhost",
]);

/** Common two-label public suffixes so sub.haldenbank.co.uk resolves to haldenbank.co.uk. */
const MULTI_PART_SUFFIXES = new Set([
  "co.uk",
  "org.uk",
  "gov.uk",
  "ac.uk",
  "nhs.uk",
  "police.uk",
  "sch.uk",
  "me.uk",
  "ltd.uk",
  "plc.uk",
  "net.uk",
  "com.au",
  "net.au",
  "org.au",
  "gov.au",
  "edu.au",
  "co.nz",
  "org.nz",
  "govt.nz",
  "co.za",
  "org.za",
  "gov.za",
  "co.in",
  "net.in",
  "org.in",
  "gov.in",
  "com.sg",
  "org.sg",
  "gov.sg",
  "com.hk",
  "org.hk",
  "gov.hk",
  "co.jp",
  "ne.jp",
  "or.jp",
  "go.jp",
  "com.br",
  "org.br",
  "gov.br",
  "com.mx",
  "org.mx",
  "gob.mx",
  "co.kr",
  "or.kr",
  "go.kr",
  "com.cn",
  "com.tw",
  "com.tr",
  "com.pl",
  "com.es",
  "co.il",
  "com.ua",
  "com.ar",
  "com.co",
  "com.my",
  "com.ph",
  "co.id",
  "co.th",
  "com.vn",
  "com.ng",
  "co.ke",
  "eu.com",
  "uk.com",
]);

export function extractRegistrableDomain(domainRaw: string): string {
  const domain = domainRaw.trim().toLowerCase().replace(/\.$/, "");
  const parts = domain.split(".").filter(Boolean);
  if (parts.length <= 2) return domain;
  const lastTwo = parts.slice(-2).join(".");
  if (MULTI_PART_SUFFIXES.has(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join(".");
  }
  return lastTwo;
}

export interface ParsedWorkEmail {
  email: string;
  canonical: string;
  domain: string;
  registrableDomain: string;
}

/** Strips +tags from the local part and computes the registrable domain for deduplication. */
export function parseWorkEmail(emailRaw: string): ParsedWorkEmail {
  const email = checkEmail(emailRaw);
  const at = email.lastIndexOf("@");
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const baseLocal = local.includes("+") ? local.slice(0, local.indexOf("+")) : local;
  const registrableDomain = extractRegistrableDomain(domain);
  return {
    email,
    canonical: `${baseLocal || local}@${registrableDomain}`,
    domain,
    registrableDomain,
  };
}

export function isBlockedPersonalOrDisposable(domain: string): "consumer" | "disposable" | null {
  const d = domain.toLowerCase();
  const reg = extractRegistrableDomain(d);
  if (DISPOSABLE_DOMAINS.has(d) || DISPOSABLE_DOMAINS.has(reg)) return "disposable";
  if (CONSUMER_DOMAINS.has(d) || CONSUMER_DOMAINS.has(reg)) return "consumer";
  return null;
}

/** Checks the domain advertises at least one real mail exchanger (rejects missing or null MX). */
export async function verifyDomainMx(domain: string): Promise<boolean> {
  if (process.env.KL_SKIP_MX_CHECK === "1") return true;
  try {
    const records = await Promise.race([
      resolveMx(domain),
      new Promise<never>((_, reject) => setTimeout(() => reject(Object.assign(new Error("timeout"), { code: "ETIMEOUT" })), 3500)),
    ]);
    return records.some((r) => Boolean(r.exchange && r.exchange !== "."));
  } catch (err) {
    const code = (err as { code?: string })?.code ?? "";
    // Authoritative negative answers: domain does not accept email.
    if (code === "ENOTFOUND" || code === "ENODATA" || code === "ESERVFAIL" || code === "EREFUSED") return false;
    // Transient timeout/network hiccup: allow through rather than blocking a real work domain.
    return true;
  }
}

/** Validates a work email address: syntax, non-consumer, non-disposable, and valid DNS MX. */
export async function checkWorkEmail(raw: unknown, opts: { skipMx?: boolean } = {}): Promise<ParsedWorkEmail> {
  const parsed = parseWorkEmail(typeof raw === "string" ? raw : "");
  const blocked = isBlockedPersonalOrDisposable(parsed.domain);
  if (blocked === "disposable") {
    throw new AppError("Disposable email addresses can't be used. Please enter your work email.");
  }
  if (blocked === "consumer") {
    throw new AppError(
      "Knowledge Lock is for teams — please use your work email address (or try the interactive demo without signing up)."
    );
  }
  if (!opts.skipMx) {
    const hasMx = await verifyDomainMx(parsed.domain);
    if (!hasMx) {
      throw new AppError("We couldn't find an email server for that domain. Check your work email and try again.");
    }
  }
  return parsed;
}

// ---------- Trial claims (GDPR-clean keyed hashes) ----------

function claimSecret(): string {
  return process.env.KL_TRIAL_SALT || process.env.KL_IP_SALT || process.env.KL_AUTHORITY_PRIVATE_KEY || "kl-trial-salt";
}

export function hashTrialClaim(kind: "domain" | "email", value: string): string {
  return createHmac("sha256", claimSecret()).update(`kl-trial:${kind}:${value.toLowerCase()}`).digest("hex");
}

/** True when neither this work domain nor canonical email has claimed a free trial before. */
export async function isTrialEligible(email: string): Promise<boolean> {
  if (isAdmin(email)) return true;
  const parsed = parseWorkEmail(email);
  if (isBlockedPersonalOrDisposable(parsed.domain)) return false;
  const domainHash = hashTrialClaim("domain", parsed.registrableDomain);
  const emailHash = hashTrialClaim("email", parsed.canonical);
  const db = await appDb();
  const [existing] = await db`
    SELECT 1 FROM kl_trial_claims
    WHERE (kind = 'domain' AND hash = ${domainHash}) OR (kind = 'email' AND hash = ${emailHash})
    LIMIT 1`;
  return !existing;
}

export type TrialClaim = "claimed" | "already_claimed";

/**
 * Claims a 14-day trial for this work domain and canonical email, inside the caller's transaction, so the
 * claim is kept only if the organisation is created with it. Also enforces the daily ceiling on new trials
 * (KL_TRIAL_MAX_NEW_ORGS_DAILY), counted from successful claims only: a refused or repeated attempt never
 * uses up a place.
 *
 * Claims are serialised with a transaction-level advisory lock, so two requests from the same domain at the
 * same moment can't both get a trial, and the daily count is exact. Trial sign-ups are rare enough that the
 * wait is negligible.
 *
 * Throws a 429 when today's ceiling is reached; the caller's transaction then rolls back.
 */
export async function claimTrialInTransaction(tx: TransactionSql, email: string): Promise<TrialClaim> {
  if (isAdmin(email)) return "claimed";
  const parsed = parseWorkEmail(email);
  const domainHash = hashTrialClaim("domain", parsed.registrableDomain);
  const emailHash = hashTrialClaim("email", parsed.canonical);

  await tx`SELECT pg_advisory_xact_lock(hashtext('kl-trial-claims'))`;
  const [existing] = await tx`
    SELECT 1 FROM kl_trial_claims
    WHERE (kind = 'domain' AND hash = ${domainHash}) OR (kind = 'email' AND hash = ${emailHash})
    LIMIT 1`;
  if (existing) return "already_claimed";

  const maxDaily = Number(process.env.KL_TRIAL_MAX_NEW_ORGS_DAILY || 25);
  const [today] = await tx<{ n: number }[]>`
    SELECT count(*)::int AS n FROM kl_trial_claims
    WHERE kind = 'domain' AND claimed_at >= (date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')`;
  if ((today?.n ?? 0) >= maxDaily) {
    const day = new Date().toISOString().slice(0, 10);
    const refusals = await postgresStore.incrementUsage(`trial-cap-alert:${day}`, 1).catch(() => 0);
    if (refusals === 1) void alertAdminsTrialCap(maxDaily).catch(() => {});
    throw new AppError(
      "We've hit today's limit for new free trials. Please try again tomorrow, or contact us if you'd like to get started today.",
      429,
      "rate_limited"
    );
  }

  const inserted = await tx`
    INSERT INTO kl_trial_claims (kind, hash)
    VALUES ('domain', ${domainHash}), ('email', ${emailHash})
    ON CONFLICT (kind, hash) DO NOTHING
    RETURNING kind`;
  if (inserted.length < 2) {
    // Another claim won in between (only possible if the advisory lock were bypassed). Undo this one.
    throw new AppError("Someone from your organisation has just started a trial. Reload the page and try again.", 409);
  }
  return "claimed";
}

async function alertAdminsTrialCap(limit: number) {
  const admins = (process.env.KL_ADMIN_EMAILS || "").split(",").map((e) => e.trim()).filter(Boolean);
  if (!admins.length) return;
  const mail = noticeEmail({
    orgName: "Guided Orchestration",
    subject: `Knowledge Lock: daily new-trial cap (${limit}) reached`,
    heading: "Daily new-trial limit reached",
    lines: [
      `Knowledge Lock reached KL_TRIAL_MAX_NEW_ORGS_DAILY (${limit}) new trial organisations today.`,
      "Check Admin for any unusual sign-up spike, or raise KL_TRIAL_MAX_NEW_ORGS_DAILY in Vercel if this is genuine launch traffic.",
    ],
    cta: "Open Admin",
    url: `${appUrl()}/app/admin`,
  });
  await Promise.all(admins.map((to) => sendEmail(to, mail.subject, mail.html, mail.text).catch(() => {})));
}

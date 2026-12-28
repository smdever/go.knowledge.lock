import { databaseUrl, ensureSchema, markSchema, schemaIsCurrent, sql } from "@/lib/demo/store/postgres";

/** Bump when the statements below change (see schemaIsCurrent). */
const APP_SCHEMA_VERSION = 11;

const g = globalThis as unknown as { __klAppSchema?: Promise<void> };

/** The product's own tables. They live in the product's database, never the demo's. */
export async function appDb() {
  if (!databaseUrl()) throw new Error("The product needs DATABASE_URL (or POSTGRES_URL).");
  if (!g.__klAppSchema) {
    const db = sql();
    g.__klAppSchema = (async () => {
      // Locks, supersessions and usage counters use the same append-only tables as the demo.
      await ensureSchema();
      if (await schemaIsCurrent(db, "app", APP_SCHEMA_VERSION)) return;
      await db`
        CREATE TABLE IF NOT EXISTS kl_organisations (
          id text PRIMARY KEY,
          name text NOT NULL,
          policy_lock_id text,
          created_at timestamptz NOT NULL DEFAULT now()
        )`;
      await db`
        CREATE TABLE IF NOT EXISTS kl_profiles (
          user_id text PRIMARY KEY,
          email text NOT NULL,
          name text NOT NULL,
          title text NOT NULL DEFAULT '',
          updated_at timestamptz NOT NULL DEFAULT now()
        )`;
      await db`
        CREATE TABLE IF NOT EXISTS kl_members (
          org_id text NOT NULL REFERENCES kl_organisations(id),
          user_id text NOT NULL,
          email text NOT NULL,
          role text NOT NULL CHECK (role IN ('owner', 'signer', 'viewer')),
          created_at timestamptz NOT NULL DEFAULT now(),
          PRIMARY KEY (org_id, user_id)
        )`;
      await db`
        CREATE TABLE IF NOT EXISTS kl_invites (
          id text PRIMARY KEY,
          org_id text NOT NULL REFERENCES kl_organisations(id),
          email text NOT NULL,
          role text NOT NULL CHECK (role IN ('owner', 'signer', 'viewer')),
          token_hash text NOT NULL UNIQUE,
          invited_by text NOT NULL,
          created_at timestamptz NOT NULL DEFAULT now(),
          expires_at timestamptz NOT NULL,
          accepted_at timestamptz,
          revoked_at timestamptz
        )`;
      await db`
        CREATE TABLE IF NOT EXISTS kl_audit (
          id bigserial PRIMARY KEY,
          org_id text,
          actor_id text,
          actor_email text,
          action text NOT NULL,
          target text,
          detail jsonb,
          at timestamptz NOT NULL DEFAULT now()
        )`;
      await db`
        CREATE TABLE IF NOT EXISTS kl_app_records (
          id text PRIMARY KEY,
          org_id text NOT NULL REFERENCES kl_organisations(id),
          kind text NOT NULL CHECK (kind IN ('requirements', 'policy')),
          status text NOT NULL CHECK (status IN ('draft', 'locked')),
          created_by text NOT NULL,
          lock_id text,
          data jsonb NOT NULL,
          created_at timestamptz NOT NULL DEFAULT now(),
          updated_at timestamptz NOT NULL DEFAULT now()
        )`;
      await db`CREATE INDEX IF NOT EXISTS kl_app_records_org ON kl_app_records (org_id, updated_at DESC)`;
      await db`
        CREATE TABLE IF NOT EXISTS kl_api_keys (
          id text PRIMARY KEY,
          org_id text NOT NULL REFERENCES kl_organisations(id),
          name text NOT NULL,
          prefix text NOT NULL,
          key_hash text NOT NULL UNIQUE,
          created_by text NOT NULL,
          created_at timestamptz NOT NULL DEFAULT now(),
          last_used_at timestamptz,
          revoked_at timestamptz
        )`;
      // Personal signing keys: each person's passkeys. Only public keys are stored.
      await db`
        CREATE TABLE IF NOT EXISTS kl_passkeys (
          id text PRIMARY KEY,
          user_id text NOT NULL,
          public_key bytea NOT NULL,
          jwk jsonb NOT NULL,
          alg integer NOT NULL,
          counter bigint NOT NULL DEFAULT 0,
          transports text[] NOT NULL DEFAULT '{}',
          name text NOT NULL,
          synced boolean NOT NULL DEFAULT false,
          created_at timestamptz NOT NULL DEFAULT now(),
          last_used_at timestamptz,
          removed_at timestamptz
        )`;
      await db`CREATE INDEX IF NOT EXISTS kl_passkeys_user ON kl_passkeys (user_id)`;
      await db`
        CREATE TABLE IF NOT EXISTS kl_passkey_challenges (
          user_id text PRIMARY KEY,
          challenge text NOT NULL,
          expires_at timestamptz NOT NULL
        )`;
      await db`ALTER TABLE kl_organisations ADD COLUMN IF NOT EXISTS require_passkeys boolean NOT NULL DEFAULT false`;
      // Slack and Teams channel webhooks. The link is encrypted (see channels.ts).
      await db`
        CREATE TABLE IF NOT EXISTS kl_channels (
          id text PRIMARY KEY,
          org_id text NOT NULL REFERENCES kl_organisations(id),
          kind text NOT NULL CHECK (kind IN ('slack', 'teams')),
          name text NOT NULL,
          url_sealed text NOT NULL,
          hint text NOT NULL,
          events text[] NOT NULL,
          created_by text NOT NULL,
          created_at timestamptz NOT NULL DEFAULT now(),
          last_ok_at timestamptz,
          last_error text,
          last_error_at timestamptz,
          failures integer NOT NULL DEFAULT 0,
          paused_at timestamptz,
          removed_at timestamptz
        )`;
      await db`CREATE INDEX IF NOT EXISTS kl_channels_org ON kl_channels (org_id)`;
      await db`ALTER TABLE kl_profiles ADD COLUMN IF NOT EXISTS slack_member_id text`;
      // Channels that already get "Locked" notices also get "Retired" ones.
      await db`UPDATE kl_channels SET events = array_append(events, 'retired') WHERE 'locked' = ANY(events) AND NOT ('retired' = ANY(events))`;
      // Requests for access from the sign-in page.
      await db`
        CREATE TABLE IF NOT EXISTS kl_access_requests (
          id text PRIMARY KEY,
          name text NOT NULL,
          email text NOT NULL,
          company text NOT NULL,
          title text NOT NULL DEFAULT '',
          message text NOT NULL DEFAULT '',
          ip_hash text,
          status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'dismissed')),
          created_at timestamptz NOT NULL DEFAULT now(),
          handled_by text,
          handled_at timestamptz,
          org_id text
        )`;
      await db`CREATE INDEX IF NOT EXISTS kl_access_requests_status ON kl_access_requests (status, created_at DESC)`;
      // Jira Cloud: one connection per organisation (API token and webhook secret encrypted), and linked issues.
      await db`
        CREATE TABLE IF NOT EXISTS kl_jira (
          org_id text PRIMARY KEY REFERENCES kl_organisations(id),
          site text NOT NULL,
          email text NOT NULL,
          token_sealed text NOT NULL,
          secret_sealed text NOT NULL,
          account_name text NOT NULL DEFAULT '',
          auto_check boolean NOT NULL DEFAULT true,
          connected_by text NOT NULL,
          connected_at timestamptz NOT NULL DEFAULT now(),
          last_webhook_at timestamptz,
          last_error text
        )`;
      await db`
        CREATE TABLE IF NOT EXISTS kl_jira_links (
          id text PRIMARY KEY,
          org_id text NOT NULL REFERENCES kl_organisations(id),
          issue_id text NOT NULL,
          issue_key text NOT NULL,
          issue_summary text NOT NULL DEFAULT '',
          lock_id text NOT NULL,
          record_id text NOT NULL,
          claim_id text,
          status text NOT NULL,
          result_summary text NOT NULL DEFAULT '',
          findings jsonb NOT NULL DEFAULT '[]'::jsonb,
          result_key text,
          text_hash text,
          checked_at timestamptz,
          checked_by text,
          auto boolean NOT NULL DEFAULT false,
          linked_by text NOT NULL,
          created_at timestamptz NOT NULL DEFAULT now(),
          unlinked_at timestamptz
        )`;
      await db`CREATE INDEX IF NOT EXISTS kl_jira_links_lock ON kl_jira_links (org_id, lock_id)`;
      await db`CREATE UNIQUE INDEX IF NOT EXISTS kl_jira_links_issue ON kl_jira_links (org_id, issue_id) WHERE unlinked_at IS NULL`;
      // Retired locks: an owner says a locked record is no longer the source of truth. The lock itself never changes.
      await db`
        CREATE TABLE IF NOT EXISTS kl_retirements (
          id text PRIMARY KEY,
          org_id text NOT NULL REFERENCES kl_organisations(id),
          lock_id text NOT NULL,
          record_id text NOT NULL,
          reason text NOT NULL,
          retired_by text NOT NULL,
          retired_by_name text NOT NULL,
          retired_at timestamptz NOT NULL DEFAULT now(),
          restored_by text,
          restored_by_name text,
          restored_at timestamptz
        )`;
      await db`CREATE UNIQUE INDEX IF NOT EXISTS kl_retirements_current ON kl_retirements (lock_id) WHERE restored_at IS NULL`;
      // Getting started: when an owner hid the checklist, and when the one reminder email went.
      await db`ALTER TABLE kl_organisations ADD COLUMN IF NOT EXISTS onboarding_dismissed_at timestamptz`;
      await db`ALTER TABLE kl_organisations ADD COLUMN IF NOT EXISTS onboarding_reminded_at timestamptz`;
      // Closing an organisation: who asked, and when everything in it will be deleted.
      await db`ALTER TABLE kl_organisations ADD COLUMN IF NOT EXISTS closing_at timestamptz`;
      await db`ALTER TABLE kl_organisations ADD COLUMN IF NOT EXISTS closing_by text`;
      await db`ALTER TABLE kl_organisations ADD COLUMN IF NOT EXISTS closing_by_name text`;
      await db`ALTER TABLE kl_organisations ADD COLUMN IF NOT EXISTS delete_after timestamptz`;
      await db`CREATE INDEX IF NOT EXISTS kl_members_user ON kl_members (user_id)`;
      await db`CREATE INDEX IF NOT EXISTS kl_invites_org ON kl_invites (org_id)`;
      await db`CREATE INDEX IF NOT EXISTS kl_audit_org ON kl_audit (org_id, at)`;
      // v10: Plans, billing, 14-day trials, anti-abuse trial claims, hourly AI credit & token metering, and Stripe webhook idempotency.
      await db`ALTER TABLE kl_organisations ADD COLUMN IF NOT EXISTS plan text NOT NULL DEFAULT 'trial'`;
      await db`ALTER TABLE kl_organisations ADD COLUMN IF NOT EXISTS billing_status text NOT NULL DEFAULT 'trialing'`;
      await db`ALTER TABLE kl_organisations ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'gbp'`;
      await db`ALTER TABLE kl_organisations ADD COLUMN IF NOT EXISTS trial_ends_at timestamptz`;
      await db`ALTER TABLE kl_organisations ADD COLUMN IF NOT EXISTS trial_reminded_day10_at timestamptz`;
      await db`ALTER TABLE kl_organisations ADD COLUMN IF NOT EXISTS trial_reminded_day13_at timestamptz`;
      await db`ALTER TABLE kl_organisations ADD COLUMN IF NOT EXISTS trial_expired_emailed_at timestamptz`;
      await db`ALTER TABLE kl_organisations ADD COLUMN IF NOT EXISTS stripe_customer_id text`;
      await db`ALTER TABLE kl_organisations ADD COLUMN IF NOT EXISTS stripe_subscription_id text`;
      await db`ALTER TABLE kl_organisations ADD COLUMN IF NOT EXISTS current_period_start timestamptz`;
      await db`ALTER TABLE kl_organisations ADD COLUMN IF NOT EXISTS current_period_end timestamptz`;
      await db`ALTER TABLE kl_organisations ADD COLUMN IF NOT EXISTS overage_cap_credits integer`;
      await db`ALTER TABLE kl_organisations ADD COLUMN IF NOT EXISTS usage_alert_period text`;
      await db`ALTER TABLE kl_organisations ADD COLUMN IF NOT EXISTS usage_alert_level text`;
      await db`ALTER TABLE kl_organisations ADD COLUMN IF NOT EXISTS custom_limits jsonb`;
      // Existing design partners created before GA have no trial_ends_at or subscription: grandfather as complimentary so nobody is locked out on deploy.
      await db`
        UPDATE kl_organisations
        SET plan = 'complimentary', billing_status = 'complimentary'
        WHERE plan = 'trial' AND trial_ends_at IS NULL AND stripe_subscription_id IS NULL`;
      await db`CREATE INDEX IF NOT EXISTS kl_organisations_stripe_customer ON kl_organisations (stripe_customer_id) WHERE stripe_customer_id IS NOT NULL`;
      await db`CREATE INDEX IF NOT EXISTS kl_organisations_stripe_sub ON kl_organisations (stripe_subscription_id) WHERE stripe_subscription_id IS NOT NULL`;
      // Keyed SHA-256 hashes of work domain and canonical email that claimed a free trial. Survives org deletion; holds zero PII.
      await db`
        CREATE TABLE IF NOT EXISTS kl_trial_claims (
          kind text NOT NULL CHECK (kind IN ('domain', 'email')),
          hash text NOT NULL,
          claimed_at timestamptz NOT NULL DEFAULT now(),
          PRIMARY KEY (kind, hash)
        )`;
      // Per-org hourly AI credit & token usage, plus Stripe Billing Meter flush cursor.
      await db`
        CREATE TABLE IF NOT EXISTS kl_ai_usage_hourly (
          org_id text NOT NULL,
          period_key text NOT NULL,
          hour_key text NOT NULL,
          credits integer NOT NULL DEFAULT 0,
          reported_credits integer NOT NULL DEFAULT 0,
          input_tokens bigint NOT NULL DEFAULT 0,
          output_tokens bigint NOT NULL DEFAULT 0,
          provider_calls jsonb NOT NULL DEFAULT '{}'::jsonb,
          updated_at timestamptz NOT NULL DEFAULT now(),
          PRIMARY KEY (org_id, hour_key)
        )`;
      await db`CREATE INDEX IF NOT EXISTS kl_ai_usage_org_period ON kl_ai_usage_hourly (org_id, period_key)`;
      await db`CREATE INDEX IF NOT EXISTS kl_ai_usage_unreported ON kl_ai_usage_hourly (org_id, hour_key) WHERE credits > reported_credits`;
      // Stripe webhook idempotency log.
      await db`
        CREATE TABLE IF NOT EXISTS kl_stripe_events (
          event_id text PRIMARY KEY,
          processed_at timestamptz NOT NULL DEFAULT now()
        )`;
      for (const table of [
        "kl_organisations",
        "kl_profiles",
        "kl_members",
        "kl_invites",
        "kl_audit",
        "kl_app_records",
        "kl_api_keys",
        "kl_passkeys",
        "kl_passkey_challenges",
        "kl_channels",
        "kl_access_requests",
        "kl_jira",
        "kl_jira_links",
        "kl_retirements",
        "kl_trial_claims",
        "kl_ai_usage_hourly",
        "kl_stripe_events",
      ]) {
        await db.unsafe(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`);
      }
      // The audit log is append-only, like locks.
      await db`
        CREATE OR REPLACE FUNCTION kl_forbid_change() RETURNS trigger AS $$
        BEGIN
          RAISE EXCEPTION 'Knowledge Lock records are append-only (% on %)', TG_OP, TG_TABLE_NAME;
        END;
        $$ LANGUAGE plpgsql`;
      await db`DROP TRIGGER IF EXISTS kl_audit_append_only ON kl_audit`;
      await db`
        CREATE TRIGGER kl_audit_append_only BEFORE UPDATE OR DELETE ON kl_audit
        FOR EACH ROW EXECUTE FUNCTION kl_forbid_change()`;
      // v11: when a paid organisation's payment first failed, for the grace period while Stripe retries.
      // Kept by a trigger, so every write of billing_status (webhooks, admin overrides) keeps it right.
      await db`ALTER TABLE kl_organisations ADD COLUMN IF NOT EXISTS past_due_since timestamptz`;
      await db`
        CREATE OR REPLACE FUNCTION kl_track_past_due() RETURNS trigger AS $$
        BEGIN
          -- Updates that don't set past_due_since carry the old value, so repeated failures keep the first date.
          IF NEW.billing_status = 'past_due' THEN
            NEW.past_due_since := coalesce(NEW.past_due_since, now());
          ELSE
            NEW.past_due_since := NULL;
          END IF;
          RETURN NEW;
        END;
        $$ LANGUAGE plpgsql`;
      await db`DROP TRIGGER IF EXISTS kl_organisations_past_due ON kl_organisations`;
      await db`
        CREATE TRIGGER kl_organisations_past_due BEFORE INSERT OR UPDATE OF billing_status, past_due_since ON kl_organisations
        FOR EACH ROW EXECUTE FUNCTION kl_track_past_due()`;
      await db`UPDATE kl_organisations SET past_due_since = now() WHERE billing_status = 'past_due' AND past_due_since IS NULL`;
      await markSchema(db, "app", APP_SCHEMA_VERSION);
    })().catch((err) => {
      g.__klAppSchema = undefined;
      throw err;
    });
  }
  await g.__klAppSchema;
  return sql();
}

# Knowledge Lock

Signed-off truth for teams and AI: business units, stakeholders and multiple AI models agree on requirements, policies and decisions, and Knowledge Lock locks the agreed version cryptographically so every team and AI agent builds from the same source.

One codebase serves both:
- **`knowledge-lock.com`** (`KL_MODE` unset): the public marketing website, pricing, and the interactive Halden Bank demo (`/demo`).
- **`app.knowledge-lock.com`** (`KL_MODE=app`): the multi-tenant production SaaS product (self-serve 14-day work-email trials, Stripe flat-tier plans with capped metered AI overages in GBP/USD, WebAuthn passkey sign-offs, Jira Cloud, Slack & Teams webhooks, read-only REST API `/api/v1/*`, and MCP server `/api/mcp`).

## Run locally

```bash
npm install
cp .env.example .env.local    # add your API keys
npm run dev                   # marketing site + demo on http://localhost:3000
```

- Without `DATABASE_URL`, the demo uses an in-memory store.
- To run the demo without live AI provider keys, use `npm run dev:stub` (fake responses, never enabled in production builds).
- To run the product locally (`app.knowledge-lock.com`), set `KL_MODE=app`, `KL_DEV_AUTH=1`, `KL_ADMIN_EMAILS=you@example.com`, and a Postgres `DATABASE_URL` in `.env.local`.
- Check provider keys & model IDs: `npm run check:models`.
- Run automated tests: `npm test`.

## Layout

- `src/lib/protocol`: core cryptographic protocol (RFC 8785 canonical JSON, SHA-256, Ed25519 lock authority, WebAuthn passkey certification, consensus evaluation). Zero runtime dependencies.
- `src/lib/app`: multi-tenant SaaS layer — Postgres schema (`db.ts`), plans & entitlements (`plans.ts`, `entitlements.ts`), Stripe billing & metered overages (`billing.ts`), work-email anti-abuse & trial claims (`work-email.ts`), Turnstile (`turnstile.ts`), records, passkeys, Jira, Slack/Teams, REST API, and MCP.
- `src/lib/demo`: Halden Bank interactive demo, model calls with token usage capture, and Postgres/in-memory store.
- `src/app`: marketing site (`(site)/`), self-serve signup (`/get-started`), scanner-proof dual auth (`/signin`, `/auth/callback`), product routes (`/app/*`), and API routes (`/api/*`).

See [DEPLOY.md](DEPLOY.md) for full production deployment, Stripe setup, and Supabase configuration.

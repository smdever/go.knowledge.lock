import Link from "next/link";
import { AlertTriangle, Lock } from "lucide-react";
import { signOut, switchOrg } from "@/app/app/actions";
import type { AppContext } from "@/lib/app/context";
import { ROLE_LABEL } from "@/lib/app/roles";
import { longDate } from "@/lib/app/orgs";
import { checkBillingWritable, pastDueGraceEndsAt, trialDaysLeft } from "@/lib/app/plans";
import AppNav, { type NavGroup, type NavLink } from "./AppNav";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://guidedorchestration.com";

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2 font-bold tracking-tight">
      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent text-on-accent">
        <Lock className="h-3.5 w-3.5" />
      </span>
      <span className={compact ? "hidden md:inline" : ""}>Knowledge Lock</span>
    </span>
  );
}

export function LegalFooter() {
  return (
    <footer className="border-t border-ink/10">
      <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-xs text-muted sm:flex-row sm:justify-between sm:px-6">
        <span>Knowledge Lock by Guided Orchestration Ltd</span>
        <span className="flex gap-4">
          <a href={`${SITE_URL}/privacy`} className="hover:text-ink">Privacy</a>
          <a href={`${SITE_URL}/terms`} className="hover:text-ink">Terms</a>
        </span>
      </div>
    </footer>
  );
}

/** Frame for pages outside the signed-in app: sign-in and invites. */
export function PublicShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-ink/10">
        <div className="mx-auto flex h-14 max-w-6xl items-center px-4 sm:px-6">
          <Brand />
        </div>
      </header>
      <main className="mx-auto w-full max-w-md flex-1 px-4 py-12 sm:py-20">{children}</main>
      <LegalFooter />
    </div>
  );
}

export default function AppShell({ ctx, children }: { ctx: AppContext; children: React.ReactNode }) {
  const owner = ctx.current?.role === "owner";
  const primary: NavLink[] = [
    { href: "/app", label: "Home" },
    ...(ctx.current
      ? [
          { href: "/app/policies", label: "Policy" },
          { href: "/app/team", label: "Team" },
          ...(owner ? [{ href: "/app/activity", label: "Activity" }] : []),
        ]
      : []),
  ];
  const menu: NavGroup[] = [
    {
      label: "Organisation settings",
      links: owner
        ? [
            { href: "/app/billing", label: "Billing" },
            { href: "/app/integrations", label: "Integrations" },
            { href: "/app/api-keys", label: "API keys" },
          ]
        : [],
    },
    {
      label: "You",
      links: [
        { href: "/app/profile", label: "Profile and passkeys" },
        { href: "/app/new-org", label: "New organisation" },
        { href: "/app/guide", label: "Guide" },
      ],
    },
    { label: "Guided Orchestration", links: ctx.admin ? [{ href: "/app/admin", label: "Admin" }] : [] },
  ];
  const billingWrite = ctx.current ? checkBillingWritable(ctx.current) : null;
  const trialDays = ctx.current?.billingStatus === "trialing" ? trialDaysLeft(ctx.current.trialEndsAt) : null;
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-ink/10 bg-bg/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Link href="/app" aria-label="Knowledge Lock home" className="shrink-0">
              <Brand />
            </Link>
            {ctx.current ? (
              <span className="hidden min-w-0 items-center gap-3 text-sm text-muted sm:flex">
                <span aria-hidden="true" className="h-4 w-px bg-ink/15" />
                <span className="truncate">{ctx.current.orgName}</span>
              </span>
            ) : null}
          </div>
          <AppNav
            primary={primary}
            menu={menu}
            user={{ name: ctx.profile?.name || ctx.user.email, email: ctx.user.email }}
            orgs={ctx.memberships.map((m) => ({ id: m.orgId, name: m.orgName, current: m.orgId === ctx.current?.orgId }))}
            roleLabel={ctx.current ? ROLE_LABEL[ctx.current.role] : undefined}
            signOut={signOut}
            switchOrg={switchOrg}
          />
        </div>
      </header>
      {ctx.current?.closing ? (
        <div role="status" className="border-b border-warn/50 bg-surface">
          <p className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2.5 text-sm sm:px-6">
            <AlertTriangle className="h-4 w-4 shrink-0 text-warn" />
            <span className="font-semibold text-warn">{ctx.current.orgName} is closing.</span>
            <span className="text-ink/80">
              It&apos;s read-only, and everything in it will be deleted on {longDate(ctx.current.closing.deleteAfter)}.
            </span>
            {owner ? (
              <Link href="/app/team#close" className="font-semibold text-steel underline hover:text-ink">
                Download or cancel
              </Link>
            ) : null}
          </p>
        </div>
      ) : ctx.current && billingWrite && !billingWrite.writable ? (
        <div role="status" className="border-b border-bad/40 bg-surface">
          <p className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2.5 text-sm sm:px-6">
            <AlertTriangle className="h-4 w-4 shrink-0 text-bad" />
            <span className="font-semibold text-bad">
              {billingWrite.reason === "trial_expired" ? "Your 14-day free trial has ended." : `${ctx.current.orgName} is read-only.`}
            </span>
            <span className="text-ink/80">
              Locked records stay readable, verifiable and exportable.
            </span>
            {owner ? (
              <Link href="/app/billing" className="font-semibold text-steel underline hover:text-ink">
                Choose a plan
              </Link>
            ) : null}
          </p>
        </div>
      ) : ctx.current?.billingStatus === "past_due" ? (
        <div role="status" className="border-b border-warn/50 bg-surface">
          <p className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2.5 text-sm sm:px-6">
            <AlertTriangle className="h-4 w-4 shrink-0 text-warn" />
            <span className="font-semibold text-warn">Payment couldn&apos;t be collected.</span>
            <span className="text-ink/80">
              {(() => {
                const graceEnds = pastDueGraceEndsAt(ctx.current);
                return graceEnds
                  ? `Everything keeps working until ${longDate(graceEnds)}. Update your payment method before then so reviews and integrations keep running.`
                  : "Update your payment method so reviews and integrations keep running.";
              })()}
            </span>
            {owner ? (
              <Link href="/app/billing" className="font-semibold text-steel underline hover:text-ink">
                Open Billing
              </Link>
            ) : null}
          </p>
        </div>
      ) : ctx.current && trialDays !== null && trialDays <= 4 ? (
        <div role="status" className="border-b border-accent/30 bg-surface">
          <p className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2.5 text-sm sm:px-6">
            <span className="font-semibold text-accent">
              {trialDays === 0 ? "Your free trial ends today." : `${trialDays} day${trialDays === 1 ? "" : "s"} left in your free trial.`}
            </span>
            {owner ? (
              <Link href="/app/billing" className="font-semibold text-steel underline hover:text-ink">
                Upgrade on Billing
              </Link>
            ) : null}
          </p>
        </div>
      ) : null}
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-12">{children}</main>
      <LegalFooter />
    </div>
  );
}

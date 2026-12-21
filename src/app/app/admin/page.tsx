import { notFound } from "next/navigation";
import { AccessRequests, CreateOrgForm } from "@/components/app/forms";
import { AdminPlanOverrideForm } from "@/components/app/BillingControls";
import { adminSetOrgPlanAction, approveAccessAction, createOrgAction, dismissAccessAction } from "@/app/app/actions";
import { listAccessRequests } from "@/lib/app/access";
import { getContext } from "@/lib/app/context";
import { listOrganisations } from "@/lib/app/orgs";
import { estimateAiCostUsd, PLANS } from "@/lib/app/plans";

const fmt = (d: Date) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(d);

/** How long after the owner joined something happened: "3 hours", "2 days". */
function after(from: Date | null, to: Date | null): string {
  if (!to) return "Not yet";
  if (!from) return fmt(to);
  const hours = Math.max(0, (to.getTime() - from.getTime()) / 36e5);
  if (hours < 1) return "Within an hour";
  if (hours < 48) return `${Math.round(hours)} hour${Math.round(hours) === 1 ? "" : "s"}`;
  return `${Math.round(hours / 24)} days`;
}

export default async function AdminPage() {
  const ctx = await getContext("/app/admin");
  if (!ctx.admin) notFound();
  const [orgs, requests] = await Promise.all([listOrganisations(), listAccessRequests()]);
  const totalCredits = orgs.reduce((s, o) => s + o.creditsUsed, 0);
  const totalEstCost = orgs.reduce((s, o) => s + estimateAiCostUsd(o.inputTokens, o.outputTokens), 0);

  return (
    <div className="max-w-6xl">
      <p className="text-sm font-semibold text-accent">Admin</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">Organisations &amp; usage</h1>
      <p className="mt-2 max-w-2xl text-[15px] text-ink/70">
        Monitor self-serve trials, paid plans, monthly AI credit burn and estimated provider cost, or provision
        complimentary and Enterprise organisations.
      </p>

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-ink/15 bg-surface p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">Organisations</p>
          <p className="mt-1 text-2xl font-bold">{orgs.length}</p>
        </div>
        <div className="rounded-xl border border-ink/15 bg-surface p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">AI credits (this month)</p>
          <p className="mt-1 font-mono text-2xl font-bold">{totalCredits.toLocaleString("en-GB")}</p>
        </div>
        <div className="rounded-xl border border-ink/15 bg-surface p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">Est. AI cost (this month)</p>
          <p className="mt-1 font-mono text-2xl font-bold">${totalEstCost.toFixed(2)}</p>
        </div>
      </div>

      {requests.length ? (
        <section className="mt-10">
          <h2 className="text-lg font-semibold">Pending legacy access requests ({requests.length})</h2>
          <AccessRequests
            approve={approveAccessAction}
            dismiss={dismissAccessAction}
            requests={requests.map((r) => ({ ...r, created: fmt(r.createdAt) }))}
          />
        </section>
      ) : null}

      <section className="mt-10">
        <h2 className="text-lg font-semibold">Create a complimentary / Enterprise organisation</h2>
        <div className="mt-4">
          <CreateOrgForm action={createOrgAction} />
        </div>
      </section>

      <section className="mt-10">
        <h2 className="text-lg font-semibold">Organisations ({orgs.length})</h2>
        {orgs.length ? (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[920px] text-left text-sm">
              <thead className="text-ink/70">
                <tr className="border-b border-ink/10">
                  <th className="py-2 font-semibold">Name</th>
                  <th className="py-2 font-semibold">Plan / Override</th>
                  <th className="py-2 font-semibold">People</th>
                  <th className="py-2 font-semibold">AI credits (mo)</th>
                  <th className="py-2 font-semibold">Est. AI cost</th>
                  <th className="py-2 font-semibold">Created</th>
                  <th className="py-2 font-semibold">First lock</th>
                </tr>
              </thead>
              <tbody>
                {orgs.map((o) => {
                  const est = estimateAiCostUsd(o.inputTokens, o.outputTokens);
                  return (
                    <tr key={o.id} className="border-b border-ink/10 align-top">
                      <td className="py-2.5 pr-3 font-semibold">
                        {o.name}
                        <span className="block text-xs font-normal text-muted">
                          {PLANS[o.plan].name} · {o.billingStatus}
                          {o.trialEndsAt && o.billingStatus === "trialing" ? ` (ends ${fmt(o.trialEndsAt)})` : ""}
                        </span>
                        {o.deleteAfter ? (
                          <span className="block text-xs font-normal text-warn">Closing, deleted {fmt(o.deleteAfter)}</span>
                        ) : null}
                      </td>
                      <td className="py-2.5 pr-3">
                        <AdminPlanOverrideForm
                          action={adminSetOrgPlanAction}
                          orgId={o.id}
                          plan={o.plan}
                          status={o.billingStatus}
                        />
                      </td>
                      <td className="py-2.5 pr-3">
                        {o.members}
                        {o.pendingInvites ? <span className="text-xs text-muted"> (+{o.pendingInvites})</span> : null}
                      </td>
                      <td className="py-2.5 pr-3 font-mono">{o.creditsUsed.toLocaleString("en-GB")}</td>
                      <td className="py-2.5 pr-3 font-mono">${est.toFixed(2)}</td>
                      <td className="py-2.5 pr-3">{fmt(o.createdAt)}</td>
                      <td className="py-2.5">{o.ownerJoinedAt ? after(o.ownerJoinedAt, o.firstLockAt) : "Owner not joined"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-3 text-sm text-ink/70">None yet.</p>
        )}
      </section>
    </div>
  );
}

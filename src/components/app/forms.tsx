"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import { Check, Copy, KeyRound, Loader2 } from "lucide-react";
import type { FormState } from "@/app/app/actions";
import { ROLE_LABEL, ROLES, type Role } from "@/lib/app/roles";
import { addPasskey } from "@/lib/app/passkey-client";
import TurnstileWidget from "./TurnstileWidget";

type Action = (prev: FormState, fd: FormData) => Promise<FormState>;

const DEMO_URL = `${(process.env.NEXT_PUBLIC_KL_DEMO_URL || "https://knowledge-lock.com").replace(/\/$/, "")}/demo`;

export const inputClass =
  "w-full rounded-lg border border-ink/20 bg-transparent px-3 py-2.5 text-[15px] outline-none focus:border-accent";

export function Submit({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className={`inline-flex items-center justify-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent transition hover:bg-accent-hover disabled:opacity-60 ${className}`}
    >
      {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
      {children}
    </button>
  );
}

export function CopyLink({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-2 flex items-center gap-2 rounded-lg border border-ink/15 p-2">
      <code className="min-w-0 flex-1 truncate text-xs">{link}</code>
      <button
        type="button"
        onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true))}
        className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-steel hover:text-ink"
      >
        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

export function Result({ state }: { state: FormState }) {
  if (state.error)
    return (
      <p role="alert" className="mt-3 text-sm font-semibold text-bad">
        {state.error}
      </p>
    );
  if (state.message)
    return (
      <div role="status" className="mt-3 text-sm text-good">
        <p className="font-semibold">{state.message}</p>
        {state.link ? <CopyLink link={state.link} /> : null}
      </div>
    );
  return null;
}

function VerifyCodeForm({ action, email, next }: { action: Action; email: string; next: string }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="mt-6 rounded-xl border border-ink/15 bg-surface p-4">
      <input type="hidden" name="email" value={email} />
      <input type="hidden" name="next" value={next} />
      <label htmlFor="otp-code" className="block text-sm font-semibold">
        Or enter the 6-digit code from your email
      </label>
      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
        <input
          id="otp-code"
          name="code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9\s-]{6,10}"
          maxLength={10}
          required
          placeholder="123456"
          className={`${inputClass} font-mono tracking-widest sm:flex-1`}
        />
        <Submit>Verify code</Submit>
      </div>
      <Result state={state} />
    </form>
  );
}

export function SignInForm({
  action,
  verifyCode,
  next,
  email,
  dev,
  turnstileKey,
}: {
  action: Action;
  verifyCode: Action;
  next: string;
  email?: string;
  dev: boolean;
  turnstileKey?: string;
}) {
  const [state, formAction] = useActionState(action, {});
  if (state.sentTo)
    return (
      <div role="status">
        <h1 className="text-2xl font-semibold tracking-tight">Check your email</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-ink/75">
          If <strong>{state.sentTo}</strong> has an account or pending invite on Knowledge Lock, we&apos;ve sent a sign-in
          link and 6-digit code to it. Both expire after an hour.
        </p>
        <VerifyCodeForm action={verifyCode} email={state.sentTo} next={state.next ?? next} />
        <p className="mt-6 text-sm text-ink/70">
          New to Knowledge Lock?{" "}
          <a href="/get-started" className="font-semibold text-steel underline hover:text-ink">Start a 14-day free trial</a>
        </p>
      </div>
    );
  return (
    <form action={formAction}>
      <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
      <p className="mt-2 text-[15px] text-ink/70">We&apos;ll email you a sign-in link and 6-digit code. No password needed.</p>
      <input type="hidden" name="next" value={next} />
      <label htmlFor="email" className="mt-6 block text-sm font-semibold">Work email</label>
      <input id="email" name="email" type="email" required autoComplete="email" defaultValue={email} className={`mt-2 ${inputClass}`} />
      <div className="mt-4">
        <TurnstileWidget siteKey={turnstileKey} resetKey={state.error} />
      </div>
      <Submit className="mt-4 w-full">Email me a sign-in link</Submit>
      {dev ? <p className="mt-3 text-xs text-warn">Local dev sign-in is on: you&apos;ll be signed in straight away.</p> : null}
      <Result state={state} />
      <p className="mt-8 border-t border-ink/10 pt-6 text-sm text-ink/70">
        New to Knowledge Lock?{" "}
        <a href="/get-started" className="font-semibold text-steel underline hover:text-ink">Start a 14-day free trial</a> or{" "}
        <a href={DEMO_URL} className="font-semibold text-steel underline hover:text-ink">try the interactive demo</a>
      </p>
    </form>
  );
}

export function GetStartedForm({
  action,
  verifyCode,
  currency,
  plan,
  dev,
  turnstileKey,
}: {
  action: Action;
  verifyCode: Action;
  currency: string;
  plan?: string;
  dev: boolean;
  turnstileKey?: string;
}) {
  const [state, formAction] = useActionState(action, {});
  const [email, setEmail] = useState("");
  const [paidIntent, setPaidIntent] = useState(Boolean(plan));

  if (state.sentTo) {
    return (
      <div role="status">
        <h1 className="text-2xl font-semibold tracking-tight">Verify your work email</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-ink/75">
          We&apos;ve sent a sign-in link and 6-digit code to <strong>{state.sentTo}</strong>. Click the link or enter the
          code below to create your workspace.
        </p>
        <VerifyCodeForm action={verifyCode} email={state.sentTo} next={state.next ?? "/app/new-org"} />
        <p className="mt-6 text-xs text-muted">
          Didn&apos;t see it? Check spam or corporate quarantine, or ask IT to allow emails from knowledge-lock.com.
        </p>
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-4">
      <div>
        <p className="text-sm font-semibold text-accent">14-day free trial · No card required</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Create your workspace</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-ink/70">
          Enter your work email to start a 14-day free trial for up to 5 team members (45 AI credits included). Personal
          webmail and disposable addresses aren&apos;t accepted.
        </p>
      </div>
      <input type="hidden" name="currency" value={currency} />
      {plan ? <input type="hidden" name="plan" value={plan} /> : null}
      {paidIntent ? <input type="hidden" name="intent" value="paid" /> : null}
      <div>
        <label htmlFor="gs-email" className="block text-sm font-semibold">Work email</label>
        <input
          id="gs-email"
          name="email"
          type="email"
          required
          autoComplete="email"
          placeholder="you@company.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={`mt-2 ${inputClass}`}
        />
      </div>
      {/* Hidden honeypot; catches automated bots. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor="gs-website">Website</label>
        <input id="gs-website" name="website" tabIndex={-1} autoComplete="off" />
      </div>
      <TurnstileWidget siteKey={turnstileKey} resetKey={state.error} />
      {state.trialUnavailable ? (
        <label className="flex items-start gap-2.5 rounded-lg border border-ink/15 bg-surface p-3 text-sm">
          <input
            type="checkbox"
            checked={paidIntent}
            onChange={(e) => setPaidIntent(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-accent"
          />
          <span>Continue with a paid workspace instead (you&apos;ll choose a plan after verifying your email).</span>
        </label>
      ) : null}
      <Submit className="w-full">{paidIntent ? "Verify work email & choose plan" : "Start 14-day free trial"}</Submit>
      {dev ? <p className="text-xs text-warn">Local dev sign-in is on: you&apos;ll skip email verification.</p> : null}
      <Result state={state} />
      <p className="text-xs text-muted">
        By continuing, you agree to our{" "}
        <a href={`${process.env.NEXT_PUBLIC_SITE_URL || "https://guidedorchestration.com"}/terms`} className="underline hover:text-ink">
          terms
        </a>{" "}
        and{" "}
        <a href={`${process.env.NEXT_PUBLIC_SITE_URL || "https://guidedorchestration.com"}/privacy`} className="underline hover:text-ink">
          privacy notice
        </a>
        .
      </p>
      <p className="border-t border-ink/10 pt-5 text-sm text-ink/70">
        Already have an account?{" "}
        <a href="/signin" className="font-semibold text-steel underline hover:text-ink">Sign in</a> ·{" "}
        <a href={DEMO_URL} className="font-semibold text-steel underline hover:text-ink">Try the demo first</a>
      </p>
    </form>
  );
}

export function ProfileForm({
  action,
  token,
  name,
  title,
  submit,
}: {
  action: Action;
  token?: string;
  name?: string;
  title?: string;
  submit: string;
}) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-4">
      {token ? <input type="hidden" name="token" value={token} /> : null}
      <div>
        <label htmlFor="name" className="block text-sm font-semibold">Your name</label>
        <input id="name" name="name" required maxLength={80} defaultValue={name} autoComplete="name" className={`mt-2 ${inputClass}`} />
      </div>
      <div>
        <label htmlFor="title" className="block text-sm font-semibold">Job title</label>
        <input id="title" name="title" maxLength={80} defaultValue={title} autoComplete="organization-title" className={`mt-2 ${inputClass}`} />
        <p className="mt-1 text-xs text-muted">Shown next to your name when you sign something off.</p>
      </div>
      <Submit>{submit}</Submit>
      <Result state={state} />
    </form>
  );
}

export function InviteForm({ action }: { action: Action }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction}>
      <div className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor="invite-email" className="sr-only">Email</label>
        <input id="invite-email" name="email" type="email" required placeholder="colleague@company.com" className={`${inputClass} sm:flex-1`} />
        <label htmlFor="invite-role" className="sr-only">Role</label>
        <select id="invite-role" name="role" defaultValue="signer" className={`${inputClass} sm:w-36`}>
          {ROLES.map((r) => (
            <option key={r} value={r}>{ROLE_LABEL[r]}</option>
          ))}
        </select>
        <Submit>Invite</Submit>
      </div>
      <Result state={state} />
    </form>
  );
}

export function RoleForm({ action, userId, role }: { action: Action; userId: string; role: Role }) {
  const [state, formAction] = useActionState(action, {});
  const select = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    if (state.error && select.current) select.current.value = role; // the change was refused
  }, [state, role]);
  return (
    <form action={formAction} className="flex items-center gap-2">
      <input type="hidden" name="userId" value={userId} />
      <label className="sr-only" htmlFor={`role-${userId}`}>Role</label>
      <select
        ref={select}
        id={`role-${userId}`}
        name="role"
        defaultValue={role}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className="rounded-lg border border-ink/15 bg-transparent px-2 py-1 text-sm"
      >
        {ROLES.map((r) => (
          <option key={r} value={r}>{ROLE_LABEL[r]}</option>
        ))}
      </select>
      {state.error ? <span role="alert" className="text-xs font-semibold text-bad">{state.error}</span> : null}
    </form>
  );
}

export function RemoveForm({ action, userId, label }: { action: Action; userId: string; label: string }) {
  const [state, formAction] = useActionState(action, {});
  const [confirming, setConfirming] = useState(false);
  return (
    <form action={formAction} className="flex items-center gap-2">
      <input type="hidden" name="userId" value={userId} />
      {confirming ? (
        <>
          <button type="submit" className="text-xs font-semibold text-bad hover:underline">Remove {label}?</button>
          <button type="button" onClick={() => setConfirming(false)} className="text-xs text-muted hover:text-ink">Cancel</button>
        </>
      ) : (
        <button type="button" onClick={() => setConfirming(true)} className="text-xs text-muted hover:text-bad">Remove</button>
      )}
      {state.error ? <span role="alert" className="text-xs font-semibold text-bad">{state.error}</span> : null}
    </form>
  );
}

export function CreateOrgForm({ action }: { action: Action }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="org-name" className="block text-sm font-semibold">Organisation name</label>
          <input id="org-name" name="name" required maxLength={80} className={`mt-2 ${inputClass}`} />
        </div>
        <div>
          <label htmlFor="owner-email" className="block text-sm font-semibold">Owner&apos;s work email</label>
          <input id="owner-email" name="ownerEmail" type="email" required className={`mt-2 ${inputClass}`} />
        </div>
      </div>
      <Submit>Create and invite the owner</Submit>
      <Result state={state} />
    </form>
  );
}

export function ApiKeyForm({ action }: { action: Action }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction}>
      <div className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor="key-name" className="sr-only">Key name</label>
        <input id="key-name" name="name" required maxLength={60} placeholder="e.g. Delivery agent, Jira sync" className={`${inputClass} sm:flex-1`} />
        <Submit>Create key</Submit>
      </div>
      <Result state={state} />
    </form>
  );
}

/** Adds a passkey on this device: the browser asks for Touch ID, Face ID, Windows Hello, a phone or a security key. */
export function AddPasskeyButton({ first }: { first: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<FormState>({});
  async function add() {
    setBusy(true);
    setState({});
    try {
      await addPasskey();
      setState({ message: "Passkey added. Your sign-offs will now be signed with it." });
      router.refresh();
    } catch (err) {
      setState({ error: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <button
        type="button"
        onClick={add}
        disabled={busy}
        className="inline-flex items-center justify-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent transition hover:bg-accent-hover disabled:opacity-60"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
        {first ? "Set up a passkey" : "Add another passkey"}
      </button>
      <Result state={state} />
    </div>
  );
}

export function RequirePasskeysForm({ action, on }: { action: Action; on: boolean }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction}>
      <label className="flex items-start gap-3 text-[15px]">
        <input type="checkbox" name="require" defaultChecked={on} className="mt-1 h-4 w-4 accent-accent" />
        <span>
          <span className="font-semibold">Require a passkey for every sign-off</span>
          <span className="block text-sm text-ink/70">
            Applies to records started after you save. Drafts already under way keep their current rule. Make sure your signers
            have set up a passkey on their Profile page first.
          </span>
        </span>
      </label>
      <Submit className="mt-4">Save</Submit>
      <Result state={state} />
    </form>
  );
}

export function SlackIdForm({ action, value }: { action: Action; value?: string | null }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction}>
      <label htmlFor="slackId" className="block text-sm font-semibold">Slack member ID (optional)</label>
      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
        <input id="slackId" name="slackId" maxLength={24} defaultValue={value ?? ""} placeholder="U0123ABCD" className={`${inputClass} font-mono sm:flex-1`} />
        <Submit>Save</Submit>
      </div>
      <p className="mt-1 text-xs text-muted">In Slack, open your profile, then ⋮ › Copy member ID. Lets our Slack notices @mention you.</p>
      <Result state={state} />
    </form>
  );
}

const EVENTS: { id: string; label: string; help: string }[] = [
  { id: "signoff_needed", label: "Sign-off needed", help: "When the AI reviewers approve a draft, mentioning who still has to sign" },
  { id: "changes_requested", label: "Changes requested", help: "When a signer asks for changes, with their comment" },
  { id: "locked", label: "Locked", help: "When a record or the policy is locked" },
  { id: "retired", label: "Retired", help: "When an owner retires a locked record, or restores one" },
];

export function AddChannelForm({ action }: { action: Action }) {
  const [state, formAction] = useActionState(action, {});
  const [kind, setKind] = useState<"slack" | "teams">("slack");
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.message) formRef.current?.reset();
  }, [state]);
  return (
    <form ref={formRef} action={formAction} className="space-y-4">
      <fieldset>
        <legend className="text-sm font-semibold">Where</legend>
        <div className="mt-2 flex gap-2">
          {(["slack", "teams"] as const).map((k) => (
            <label key={k} className={`cursor-pointer rounded-lg border px-4 py-2 text-sm font-semibold ${kind === k ? "border-accent text-ink" : "border-ink/20 text-ink/70"}`}>
              <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="sr-only" />
              {k === "slack" ? "Slack" : "Microsoft Teams"}
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor="channel-name" className="block text-sm font-semibold">Channel name</label>
        <input id="channel-name" name="name" required maxLength={60} placeholder={kind === "slack" ? "#delivery-signoffs" : "Delivery › Sign-offs"} className={`mt-2 ${inputClass}`} />
      </div>
      <div>
        <label htmlFor="channel-url" className="block text-sm font-semibold">Webhook link</label>
        <input id="channel-url" name="url" required type="url" autoComplete="off" spellCheck={false}
          placeholder={kind === "slack" ? "https://hooks.slack.com/services/…" : "https://….powerplatform.com/… or https://….logic.azure.com/…"}
          className={`mt-2 ${inputClass} font-mono text-sm`} />
        <p className="mt-1 text-xs text-muted">
          {kind === "slack"
            ? "In Slack: create an app at api.slack.com/apps, turn on Incoming Webhooks, add one for the channel and copy its link."
            : "In Teams: open the channel's ⋯ menu › Workflows › “Post to a channel when a webhook request is received”, then copy the link it gives you."}{" "}
          Treat the link like a password. We store it encrypted.
        </p>
      </div>
      <fieldset>
        <legend className="text-sm font-semibold">Post when</legend>
        <div className="mt-2 space-y-2">
          {EVENTS.map((e) => (
            <label key={e.id} className="flex items-start gap-3 text-[15px]">
              <input type="checkbox" name="events" value={e.id} defaultChecked className="mt-1 h-4 w-4 accent-accent" />
              <span>
                {e.label}
                <span className="block text-sm text-ink/70">{e.help}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <Submit>Connect and send a test</Submit>
      <Result state={state} />
    </form>
  );
}

export function TestChannelButton({ action, id }: { action: Action; id: string }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="inline">
      <input type="hidden" name="id" value={id} />
      <TextSubmit>Send a test</TextSubmit>
      {state.message ? <span className="ml-2 text-sm text-good">{state.message}</span> : null}
      {state.error ? <span className="ml-2 text-sm text-bad">{state.error}</span> : null}
    </form>
  );
}

function TextSubmit({ children }: { children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="text-sm font-semibold text-steel hover:text-ink disabled:opacity-50">
      {pending ? "Sending…" : children}
    </button>
  );
}

export function RequestAccessForm({ action }: { action: Action }) {
  const [state, formAction] = useActionState(action, {});
  if (state.sentTo)
    return (
      <div role="status">
        <h1 className="text-2xl font-semibold tracking-tight">Thanks, we&apos;ve got your request</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-ink/75">
          We&apos;ll get back to you at <strong>{state.sentTo}</strong>, usually within two working days. If your organisation is
          already on Knowledge Lock, one of its owners can invite you straight away.
        </p>
        <p className="mt-6 text-sm">
          <a href="/signin" className="font-semibold text-steel underline hover:text-ink">Back to sign in</a>
        </p>
      </div>
    );
  return (
    <form action={formAction} className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Request access</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-ink/70">
          Knowledge Lock is open to a small group of design partners. Tell us a little about you and we&apos;ll be in touch. If
          your organisation already uses it, ask one of its owners to invite you instead.
        </p>
        <p className="mt-2 text-sm text-ink/70">
          Want to look around first?{" "}
          <a href={DEMO_URL} className="font-semibold text-steel underline hover:text-ink">Try the interactive demo</a>. No
          sign-up, about three minutes.
        </p>
      </div>
      <div>
        <label htmlFor="ra-name" className="block text-sm font-semibold">Your name</label>
        <input id="ra-name" name="name" required maxLength={80} autoComplete="name" className={`mt-2 ${inputClass}`} />
      </div>
      <div>
        <label htmlFor="ra-email" className="block text-sm font-semibold">Work email</label>
        <input id="ra-email" name="email" type="email" required autoComplete="email" className={`mt-2 ${inputClass}`} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="ra-company" className="block text-sm font-semibold">Organisation</label>
          <input id="ra-company" name="company" required maxLength={120} autoComplete="organization" className={`mt-2 ${inputClass}`} />
        </div>
        <div>
          <label htmlFor="ra-title" className="block text-sm font-semibold">Job title</label>
          <input id="ra-title" name="title" maxLength={80} autoComplete="organization-title" className={`mt-2 ${inputClass}`} />
        </div>
      </div>
      <div>
        <label htmlFor="ra-message" className="block text-sm font-semibold">What would you like to use it for? (optional)</label>
        <textarea id="ra-message" name="message" rows={4} maxLength={1000} className={`mt-2 ${inputClass}`} />
      </div>
      {/* Hidden from people; catches bots. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor="ra-website">Website</label>
        <input id="ra-website" name="website" tabIndex={-1} autoComplete="off" />
      </div>
      <Submit className="w-full">Send request</Submit>
      <p className="text-xs text-muted">
        We use these details only to reply to you and set up access. See our{" "}
        <a href={`${process.env.NEXT_PUBLIC_SITE_URL || "https://guidedorchestration.com"}/privacy`} className="underline hover:text-ink">
          privacy notice
        </a>
        .
      </p>
      <Result state={state} />
      <p className="border-t border-ink/10 pt-6 text-sm text-ink/70">
        Already have access? <a href="/signin" className="font-semibold text-steel underline hover:text-ink">Sign in</a>
      </p>
    </form>
  );
}

export interface AccessRequestView {
  id: string;
  name: string;
  email: string;
  company: string;
  title: string;
  message: string;
  created: string;
}

/** Pending access requests. One result area above the list, so it stays put when an approved request drops off. */
export function AccessRequests({
  requests,
  approve,
  dismiss,
}: {
  requests: AccessRequestView[];
  approve: Action;
  dismiss: (fd: FormData) => Promise<void>;
}) {
  const [state, formAction] = useActionState(approve, {});
  return (
    <div>
      <Result state={state} />
      {requests.length ? (
        <ul className="mt-3 divide-y divide-ink/10 border-y border-ink/10">
          {requests.map((r) => (
            <li key={r.id} className="py-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold">
                    {r.name}
                    {r.title ? <span className="font-normal text-ink/70">, {r.title}</span> : null}
                    <span className="font-normal text-ink/70"> at {r.company}</span>
                  </p>
                  <p className="text-sm text-ink/70">
                    <a href={`mailto:${r.email}`} className="hover:text-ink">{r.email}</a> · {r.created}
                  </p>
                  {r.message ? <p className="mt-2 max-w-2xl whitespace-pre-line text-sm text-ink/80">&ldquo;{r.message}&rdquo;</p> : null}
                </div>
                <form action={dismiss}>
                  <input type="hidden" name="id" value={r.id} />
                  <button type="submit" className="text-sm text-muted hover:text-bad">Dismiss</button>
                </form>
              </div>
              <form action={formAction} className="mt-3">
                <input type="hidden" name="id" value={r.id} />
                <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                  <div className="sm:flex-1">
                    <label htmlFor={`org-${r.id}`} className="block text-xs font-semibold text-ink/70">Organisation name</label>
                    <input id={`org-${r.id}`} name="orgName" defaultValue={r.company} maxLength={80} className={`mt-1 ${inputClass}`} />
                  </div>
                  <Submit>Create and invite as owner</Submit>
                </div>
              </form>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-ink/70">No requests waiting. People can ask for access from the sign-in page.</p>
      )}
    </div>
  );
}

export function JiraConnectForm({ action, site, email }: { action: Action; site?: string; email?: string }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-4">
      <div>
        <label htmlFor="jira-site" className="block text-sm font-semibold">Jira site</label>
        <input id="jira-site" name="site" required defaultValue={site} placeholder="yourcompany.atlassian.net" autoComplete="off" spellCheck={false} className={`mt-2 ${inputClass}`} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="jira-email" className="block text-sm font-semibold">Jira account email</label>
          <input id="jira-email" name="email" type="email" required defaultValue={email} autoComplete="off" className={`mt-2 ${inputClass}`} />
        </div>
        <div>
          <label htmlFor="jira-token" className="block text-sm font-semibold">API token</label>
          <input id="jira-token" name="token" type="password" required autoComplete="off" className={`mt-2 ${inputClass} font-mono`} />
        </div>
      </div>
      <p className="text-xs text-muted">
        Create a token at id.atlassian.com › Security › API tokens. We recommend a dedicated Jira account (such as
        &ldquo;Knowledge Lock bot&rdquo;) with access to the projects you&apos;ll link, because comments are posted as that account. The token
        is stored encrypted.
      </p>
      <Submit>{site ? "Update connection" : "Connect Jira"}</Submit>
      <Result state={state} />
    </form>
  );
}

export function ToggleForm({ action, name, on, label, help }: { action: Action; name: string; on: boolean; label: string; help: string }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction}>
      <label className="flex items-start gap-3 text-[15px]">
        <input type="checkbox" name={name} defaultChecked={on} className="mt-1 h-4 w-4 accent-accent" />
        <span>
          <span className="font-semibold">{label}</span>
          <span className="block text-sm text-ink/70">{help}</span>
        </span>
      </label>
      <Submit className="mt-3">Save</Submit>
      <Result state={state} />
    </form>
  );
}

// ---------- Your data, leaving and closing ----------

function DangerSubmit({ children, disabled }: { children: React.ReactNode; disabled?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending || disabled}
      className="inline-flex items-center gap-2 rounded-lg bg-bad px-4 py-2 text-sm font-semibold text-bg hover:opacity-90 disabled:opacity-50"
    >
      {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
      {children}
    </button>
  );
}

export function LeaveOrgForm({ action, orgId, orgName }: { action: Action; orgId: string; orgName: string }) {
  const [state, formAction] = useActionState(action, {});
  const [confirming, setConfirming] = useState(false);
  return (
    <form action={formAction} className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
      <input type="hidden" name="orgId" value={orgId} />
      {confirming ? (
        <>
          <button type="submit" className="text-sm font-semibold text-bad hover:underline">Leave {orgName}?</button>
          <button type="button" onClick={() => setConfirming(false)} className="text-sm text-ink/70 hover:text-ink">Cancel</button>
        </>
      ) : (
        <button type="button" onClick={() => setConfirming(true)} className="text-sm font-semibold text-steel hover:text-ink">Leave</button>
      )}
      {state.error ? <span role="alert" className="basis-full text-right text-sm font-semibold text-bad">{state.error}</span> : null}
    </form>
  );
}

/** Typing a value (an email or organisation name) to confirm something that can't be undone. */
function TypeToConfirm({
  action,
  expected,
  label,
  button,
  extra,
}: {
  action: Action;
  expected: string;
  label: React.ReactNode;
  button: string;
  extra?: React.ReactNode;
}) {
  const [state, formAction] = useActionState(action, {});
  const [value, setValue] = useState("");
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center rounded-lg border border-bad/50 px-4 py-2 text-sm font-semibold text-bad hover:border-bad"
      >
        {button}
      </button>
    );
  return (
    <form action={formAction} className="max-w-md rounded-xl border border-bad/40 bg-surface p-4">
      {extra}
      <label htmlFor="confirm-value" className="block text-sm font-semibold">{label}</label>
      <input
        id="confirm-value"
        name="confirm"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        autoComplete="off"
        spellCheck={false}
        className={`mt-2 ${inputClass}`}
      />
      {state.error ? <p role="alert" className="mt-2 text-sm font-semibold text-bad">{state.error}</p> : null}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <DangerSubmit disabled={value.trim().toLowerCase() !== expected.trim().toLowerCase()}>{button}</DangerSubmit>
        <button type="button" onClick={() => setOpen(false)} className="px-2 py-2 text-sm font-semibold text-steel hover:text-ink">
          Cancel
        </button>
      </div>
    </form>
  );
}

export function DeleteAccountForm({ action, email }: { action: Action; email: string }) {
  return (
    <TypeToConfirm
      action={action}
      expected={email}
      button="Delete my account"
      label={
        <>
          Type your email address, <span className="font-mono">{email}</span>, to confirm
        </>
      }
    />
  );
}

export function CloseOrgForm({ action, orgName, days }: { action: Action; orgName: string; days: number }) {
  return (
    <TypeToConfirm
      action={action}
      expected={orgName}
      button={`Close ${orgName}`}
      extra={
        <p className="mb-3 text-sm leading-relaxed text-ink/80">
          Everyone in {orgName} will be emailed. It becomes read-only straight away, and in {days} days everything in it is
          permanently deleted. Any owner can cancel before then.
        </p>
      }
      label={
        <>
          Type the organisation&apos;s name, <strong>{orgName}</strong>, to confirm
        </>
      }
    />
  );
}

export function CancelClosureForm({ action }: { action: (prev: FormState) => Promise<FormState> }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction}>
      <Submit>Cancel the closure</Submit>
      {state.error ? <p role="alert" className="mt-2 text-sm font-semibold text-bad">{state.error}</p> : null}
    </form>
  );
}

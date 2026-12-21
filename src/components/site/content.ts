/** Copy for the Knowledge Lock website at knowledge-lock.com. */

export const SITE_URL = (process.env.NEXT_PUBLIC_KL_DEMO_URL || "https://knowledge-lock.com").replace(/\/$/, "");
export const APP_URL = (process.env.NEXT_PUBLIC_KL_APP_URL || "https://app.knowledge-lock.com").replace(/\/$/, "");
export const GO_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://guidedorchestration.com").replace(/\/$/, "");

export const GET_STARTED_URL = `${APP_URL}/get-started`;
export const SIGN_IN_URL = `${APP_URL}/signin`;
/** The Guided Orchestration contact form, with "Enterprise" enquiry pre-selected. */
export const TALK_TO_US_URL = `${GO_URL}/?enquiry=enterprise#get-started`;

export const TITLE = "Knowledge Lock: signed-off truth for teams and AI";
export const DESCRIPTION =
  "Stakeholders and AI models agree on requirements, policies and decisions. Knowledge Lock locks the agreed version, so teams and AI agents build from it.";

export type StepId = "propose" | "review" | "lock" | "build";

export const STEPS: { id: StepId; title: string; text: string }[] = [
  { id: "propose", title: "Propose", text: "Your team writes down what needs agreeing, one short statement per line." },
  {
    id: "review",
    title: "Review",
    text: "Several AI models check every line against your policy. When one objects, it says why and suggests new wording. Named people then sign off for themselves.",
  },
  { id: "lock", title: "Lock", text: "The agreed wording is locked and signed, with who agreed it, which models reviewed it, and when." },
  {
    id: "build",
    title: "Build from it",
    text: "Teams and AI agents work from the locked version. Work that departs from it is flagged, and any change goes back through review as a new version.",
  },
];

export const SHOTS: Record<StepId, { caption: string; alt: string; height: number; phoneHeight: number }> = {
  propose: {
    caption: "Your team writes down what needs agreeing, such as requirements, rules, decisions or facts, one short statement per line.",
    alt: "A draft record titled One of these requirements breaks the bank's policy, listing numbered requirements R1 to R5 for an AI complaints assistant.",
    height: 1002,
    phoneHeight: 1242,
  },
  review: {
    caption: "Several AI models check every line against your policy. When one objects, it says why and suggests new wording, and nothing can be locked until it's resolved.",
    alt: "A blocked requirement, R4, showing its current wording, why it breaks policy P1, and suggested replacement wording from Anthropic with a button to use it and review again.",
    height: 1147,
    phoneHeight: 1720,
  },
  lock: {
    caption: "Once the AI reviewers and your named signers approve, the exact wording is locked and signed, with who agreed it and when.",
    alt: "A locked record marked Locked v1, headed Locked. This is now the signed-off version, with its seven requirements listed.",
    height: 1259,
    phoneHeight: 1216,
  },
  build: {
    caption: "Teams and AI agents work from the locked version. Tickets, specs and Jira issues are checked against it, and anything that departs from it is flagged.",
    alt: "The Build from it tab, checking a backlog ticket against the locked record. Two findings: the ticket departs from R1, and an auto-close rule isn't covered.",
    height: 1221,
    phoneHeight: 1362,
  },
};

export interface GalleryShot {
  id: string;
  tag: string;
  title: string;
  caption: string;
  alt: string;
  /** Single image path (e.g. "/knowledge-lock/my-screen.webp"), OR light/dark responsive variants below. */
  src: string;
  darkSrc?: string;
  phoneSrc?: string;
  darkPhoneSrc?: string;
  width: number;
  height: number;
}

/**
 * Screenshots shown in the front-page gallery and fullscreen carousel.
 * To add another screenshot, append a new entry below (only `src` is required; `darkSrc`/`phoneSrc` are optional).
 */
export const GALLERY_SHOTS: GalleryShot[] = [
  {
    id: "propose",
    tag: "Drafting",
    title: "Write statements line by line",
    caption: SHOTS.propose.caption,
    alt: SHOTS.propose.alt,
    src: "/knowledge-lock/propose-light.webp",
    darkSrc: "/knowledge-lock/propose-dark.webp",
    phoneSrc: "/knowledge-lock/propose-light-phone.webp",
    darkPhoneSrc: "/knowledge-lock/propose-dark-phone.webp",
    width: 1200,
    height: SHOTS.propose.height,
  },
  {
    id: "review",
    tag: "AI review",
    title: "Multi-model policy objections & fixes",
    caption: SHOTS.review.caption,
    alt: SHOTS.review.alt,
    src: "/knowledge-lock/review-light.webp",
    darkSrc: "/knowledge-lock/review-dark.webp",
    phoneSrc: "/knowledge-lock/review-light-phone.webp",
    darkPhoneSrc: "/knowledge-lock/review-dark-phone.webp",
    width: 1200,
    height: SHOTS.review.height,
  },
  {
    id: "lock",
    tag: "Signed & locked",
    title: "Immutable record with verifiable sign-off",
    caption: SHOTS.lock.caption,
    alt: SHOTS.lock.alt,
    src: "/knowledge-lock/lock-light.webp",
    darkSrc: "/knowledge-lock/lock-dark.webp",
    phoneSrc: "/knowledge-lock/lock-light-phone.webp",
    darkPhoneSrc: "/knowledge-lock/lock-dark-phone.webp",
    width: 1200,
    height: SHOTS.lock.height,
  },
  {
    id: "build",
    tag: "Build from it",
    title: "Drift checks on tickets, Jira & specs",
    caption: SHOTS.build.caption,
    alt: SHOTS.build.alt,
    src: "/knowledge-lock/build-light.webp",
    darkSrc: "/knowledge-lock/build-dark.webp",
    phoneSrc: "/knowledge-lock/build-light-phone.webp",
    darkPhoneSrc: "/knowledge-lock/build-dark-phone.webp",
    width: 1200,
    height: SHOTS.build.height,
  },
];

export const CHECKS = [
  {
    title: "Locked records never change",
    text: "Every edit opens a new version with its own review and sign-off, while earlier versions stay side-by-side to compare.",
  },
  {
    title: "Anyone can verify a record",
    text: "Every locked record is cryptographically signed, so anyone can verify it hasn't changed down to a single word.",
  },
  {
    title: "AI reviews, people decide",
    text: "Multiple AI models check and suggest. Named people make the final sign-off and stay accountable for it.",
  },
];

export const SECURITY_POINTS = [
  {
    title: "UK-hosted with isolated tenants",
    text: "Hosted in London with database row-level security, encrypted integration secrets and an append-only audit log.",
  },
  {
    title: "Cryptographic & passkey sign-offs",
    text: "Every lock is hashed (RFC 8785, SHA-256) and signed (Ed25519), with optional WebAuthn passkey signatures per person.",
  },
  {
    title: "Your data stays yours",
    text: "Download your entire organisation as verifiable JSON any time, or close it with guaranteed 30-day permanent deletion.",
  },
];

export const USE_CASES = [
  { title: "Requirements sign-off", text: "Lock the spec before AI-assisted build starts, so every team and agent works from the same version." },
  { title: "Policy for AI agents", text: "The approved version of what an agent may say or do, and who approved it." },
  { title: "Audit evidence", text: "What was agreed, by whom and by which models, and when. Ready for regulators and internal risk." },
  { title: "Cross-unit decisions", text: "One record of truth when business units plan and deliver in different ways." },
];

export const INTEGRATIONS = [
  { title: "Jira", text: "Check issues against a locked record, re-check them automatically when they change, and create one issue per requirement." },
  { title: "Slack and Microsoft Teams", text: "Notices when something needs signing off, or has been locked or retired." },
  { title: "API & MCP", text: "Connect coding and delivery AI agents via our read-only REST API or Model Context Protocol (MCP) server." },
];

export const FAQS = [
  {
    question: "What is Knowledge Lock?",
    answer:
      "Knowledge Lock records what stakeholders and multiple AI models have agreed on, such as requirements, policies or decisions, then locks it cryptographically. Teams and agents build from the locked version, and any change reopens review instead of silently drifting.",
  },
  {
    question: "How is this different from an approval workflow or a shared wiki?",
    answer:
      "An approval workflow records that someone clicked approve, and a wiki can be edited by anyone at any time. Knowledge Lock has multiple AI models and named people review the content itself, locks the agreed version so any change is detectable, and gives teams and AI agents that exact version to work from.",
  },
  {
    question: "How does the 14-day free trial work?",
    answer:
      "Sign up with your work email — no payment card needed. Your workspace includes up to 5 team members, 5 active records plus your policy, and 45 AI credits (~10 full 3-model reviews and 15 checks). If you don't upgrade after 14 days, anything you locked stays readable, verifiable and exportable.",
  },
  {
    question: "How do flat plans and AI credit overages work?",
    answer:
      "Plans are priced per team rather than per seat, so you can invite occasional signers and viewers without paying extra. Each plan includes a monthly pool of AI credits (3 credits for a 3-model review, 1 credit for an ask or drift check). Extra usage above your allowance is metered per 100 credits and stopped automatically at a monthly safety cap you control — including 0 for a hard stop.",
  },
  {
    question: "Who is it for?",
    answer:
      "Organisations where several business units, or business and engineering teams, need to work from the same agreed requirements, policies and decisions. It matters most in regulated sectors such as the public sector and financial services, where you need to show what was agreed and by whom.",
  },
  {
    question: "Is it hosted, or can we run it ourselves?",
    answer:
      "Knowledge Lock is a London-hosted cloud product with self-serve plans. For organisations needing invoice billing, a Data Processing Addendum, custom limits or private deployment, get in touch through our Enterprise enquiry form.",
  },
];

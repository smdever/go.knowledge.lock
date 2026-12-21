import Link from "next/link";
import { Lock } from "lucide-react";
import { isAppMode } from "@/lib/mode";

export default function NotFound() {
  const home = isAppMode() ? "/app" : "/";
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 text-center">
      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-on-accent">
        <Lock className="h-5 w-5" aria-hidden="true" />
      </span>
      <p className="mt-5 font-mono text-xs font-semibold uppercase tracking-wider text-accent">404</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">Page not found</h1>
      <p className="mt-3 max-w-md text-[15px] leading-relaxed text-ink/75">
        That page doesn&apos;t exist or may have moved.
      </p>
      <Link
        href={home}
        className="mt-6 inline-flex rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover"
      >
        Back to Knowledge Lock
      </Link>
    </div>
  );
}

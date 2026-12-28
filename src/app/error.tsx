"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function ErrorPage({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  const digest = error instanceof Error && "digest" in error ? String((error as { digest?: string }).digest ?? "") : "";

  useEffect(() => {
    console.error("[knowledge-lock] route error", error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 text-center">
      <p className="font-mono text-xs font-semibold uppercase tracking-wider text-bad">Unexpected error</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">Something went wrong</h1>
      <p className="mt-3 max-w-md text-[15px] leading-relaxed text-ink/75">
        We hit an unexpected problem loading this page. Your locked records and data are safe — try again in a moment.
      </p>
      {digest ? <p className="mt-2 font-mono text-xs text-muted">Reference: {digest}</p> : null}
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => retry()}
          className="inline-flex rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover"
        >
          Try again
        </button>
        <Link
          href="/"
          className="inline-flex rounded-lg border border-ink/20 px-4 py-2.5 text-sm font-semibold hover:border-accent hover:text-accent"
        >
          Go home
        </Link>
      </div>
    </div>
  );
}

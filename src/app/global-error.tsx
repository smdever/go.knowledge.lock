"use client";

export default function GlobalError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  const digest = error instanceof Error && "digest" in error ? String((error as { digest?: string }).digest ?? "") : "";

  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col items-center justify-center bg-[#f6f4ef] px-4 text-center font-sans text-[#293241]">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#b8442a]">Unexpected error</p>
        <h1 className="mt-2 text-2xl font-semibold">Something went wrong</h1>
        <p className="mt-3 max-w-md text-sm opacity-80">
          We hit an unexpected problem. Try reloading the page.
        </p>
        {digest ? <p className="mt-2 font-mono text-xs opacity-60">Reference: {digest}</p> : null}
        <button
          type="button"
          onClick={() => retry()}
          className="mt-6 rounded-lg bg-[#b8442a] px-5 py-2.5 text-sm font-semibold text-white"
        >
          Try again
        </button>
      </body>
    </html>
  );
}

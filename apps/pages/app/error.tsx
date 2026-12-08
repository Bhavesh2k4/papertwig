"use client";

// Shown when a page fails to load. The error itself is logged on the server
// (instrumentation.ts); only its digest is shown, so a visitor can quote it.
export default function ErrorPage({ error }: { error: Error & { digest?: string } }) {
  return (
    <main className="mx-auto grid max-w-xl gap-3 px-4 py-16 sm:px-8">
      <h1 className="font-display text-h3 font-extrabold">Something went wrong</h1>
      <p className="text-muted-foreground">This page could not load. Please try again shortly.</p>
      {error.digest ? (
        <p className="text-sm text-muted-foreground">Reference: {error.digest}</p>
      ) : null}
    </main>
  );
}

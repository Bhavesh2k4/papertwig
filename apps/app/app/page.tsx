import Link from "next/link";

// Placeholder until the landing page (Phase 7).
export default function Home() {
  return (
    <main className="mx-auto max-w-2xl px-6 py-16">
      <h1 className="text-3xl font-semibold">Papertwig</h1>
      <p className="mt-4">Dashboard, marketing, auth and billing.</p>
      {/* The dashboard is a 404 in production until Phase 2 adds sign-in. */}
      {process.env.NODE_ENV === "production" ? null : (
        <p className="mt-4">
          <Link href="/dashboard" className="text-tool-ink underline underline-offset-4">
            Open the dashboard (dev only)
          </Link>
        </p>
      )}
    </main>
  );
}

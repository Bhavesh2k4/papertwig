import Link from "next/link";

// Placeholder until the landing page (Phase 7).
export default function Home() {
  return (
    <main className="mx-auto max-w-2xl px-6 py-16">
      <h1 className="text-3xl font-semibold">Papertwig</h1>
      <p className="mt-4">Dashboard, marketing, auth and billing.</p>
      <p className="mt-4">
        <Link href="/sign-in" className="text-tool-ink underline underline-offset-4">
          Sign in
        </Link>
      </p>
      <p className="mt-4">
        <Link href="/privacy" className="text-tool-ink underline underline-offset-4">
          Privacy notice
        </Link>
      </p>
    </main>
  );
}

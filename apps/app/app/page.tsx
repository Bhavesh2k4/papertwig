import { readSignupSource, withSignupSource } from "@papertwig/core/badge";
import Link from "next/link";

// Placeholder until the landing page (Phase 7). A visitor from a form's badge
// (`?utm_source=badge`, Phase 5 slice 2) keeps the tag on the Sign in link; the real
// landing page must keep doing so.
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const source = readSignupSource((await searchParams).utm_source);
  return (
    <main className="mx-auto max-w-2xl px-6 py-16">
      <h1 className="text-3xl font-semibold">Papertwig</h1>
      <p className="mt-4">Dashboard, marketing, auth and billing.</p>
      <p className="mt-4">
        <Link
          href={withSignupSource("/sign-in", source)}
          className="text-tool-ink underline underline-offset-4"
        >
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

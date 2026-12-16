import { readSignupSource, withSignupSource } from "@papertwig/core/badge";
import Link from "next/link";

// Until the designed landing page (Phase 12): what Papertwig is, plainly, so the live site
// matches what Dodo Payments is told (Phase 6 slice 3). A visitor from a form's badge
// (`?utm_source=badge`, Phase 5 slice 2) keeps the tag on the Sign in link; the real landing
// page must keep doing so.
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const source = readSignupSource((await searchParams).utm_source);
  return (
    <main className="mx-auto grid max-w-2xl gap-6 px-6 pt-10 pb-16">
      <h1 className="text-3xl font-semibold">Papertwig</h1>
      <p>
        Small tools for makers, in one subscription. <strong>Pitcher Forms</strong> builds forms and
        waitlists you can share with a link or put on your own site, and collects the answers for
        you.
      </p>
      <p>
        Coming next: <strong>Acorn Feedback</strong>, a board where your users suggest and vote on
        ideas, with a roadmap and changelog, and <strong>Dandelion Testimonials</strong>, to collect
        testimonials and show them on your site.
      </p>
      <p>
        Start on the free plan; paid plans raise the limits and remove the badge. See{" "}
        <Link href="/pricing" className="text-tool-ink underline underline-offset-4">
          pricing
        </Link>
        .
      </p>
      <p>
        <Link
          href={withSignupSource("/sign-in", source)}
          className="text-tool-ink underline underline-offset-4"
        >
          Sign in
        </Link>
      </p>
    </main>
  );
}

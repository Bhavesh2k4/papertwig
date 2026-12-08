import { FormDefinition, hiddenFromLink } from "@papertwig/core";
import { Eyebrow } from "@papertwig/ui/components/typography";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Demo } from "./demo";
import { SAMPLES, type SampleName } from "./samples";

// Development only: the public form renderer with sample forms (Phase 3 slice 3), until
// the builder's preview (slice 4) and published pages (slice 5) use it.
export const metadata: Metadata = { title: "Form renderer (dev)", robots: { index: false } };

const names = Object.keys(SAMPLES) as SampleName[];

export default async function DevFormPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (process.env.NODE_ENV === "production") notFound();
  const params = await searchParams;
  const name = names.find((n) => n === params.form) ?? "every";
  const definition = FormDefinition.parse(SAMPLES[name]);
  const link = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (typeof v === "string") link.set(k, v);

  return (
    <main data-tool="forms" className="mx-auto grid max-w-2xl gap-8 px-4 py-10 sm:px-8">
      <header className="grid gap-3">
        <Eyebrow className="text-muted-foreground">Development only</Eyebrow>
        <nav aria-label="Sample forms" className="flex flex-wrap gap-3 text-sm">
          {names.map((n) => (
            <Link
              key={n}
              href={`/dev/form?form=${n}`}
              aria-current={n === name ? "page" : undefined}
              className="underline-offset-4 hover:underline aria-[current=page]:font-semibold"
            >
              {n}
            </Link>
          ))}
        </nav>
        <h1 className="font-display text-h2 font-extrabold">Sample: {name}</h1>
      </header>
      <Demo key={name} definition={definition} hidden={hiddenFromLink(definition, link)} />
    </main>
  );
}

import type { Metadata } from "next";

export const metadata: Metadata = { title: "Not found" };

// No link home: a pages host belongs to a customer's project, not to Papertwig.
export default function NotFound() {
  return (
    <main className="mx-auto grid max-w-xl gap-3 px-4 py-16 sm:px-8">
      <h1 className="font-display text-h3 font-extrabold">Form not found</h1>
      <p className="text-muted-foreground">
        This form does not exist or is not published. Check the link you were given.
      </p>
    </main>
  );
}

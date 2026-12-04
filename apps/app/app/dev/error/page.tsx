import type { Metadata } from "next";
import { notFound } from "next/navigation";

// Development only: throws so the error page can be seen and tested (e2e/shell.spec.ts).
export const metadata: Metadata = { title: "Error test (dev)", robots: { index: false } };

export default function DevErrorPage(): never {
  if (process.env.NODE_ENV === "production") notFound();
  throw new Error("Deliberate test error SECRET-MARKER from /dev/error");
}

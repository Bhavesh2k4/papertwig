import { NotFoundPage } from "@papertwig/ui/not-found";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Page not found" };
// vinext adds <meta name="robots" content="noindex"> to not-found pages itself.

export default function NotFound() {
  return <NotFoundPage homeHref="/" logoHref="/" />;
}

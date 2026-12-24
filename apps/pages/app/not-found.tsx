import { NotFoundPage } from "@papertwig/ui/not-found";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Page not found" };
// vinext adds <meta name="robots" content="noindex"> to not-found pages itself.

// The wordmark is not a link here: a pages host belongs to a customer's project, so
// "Go to the home page" goes to this host's own root.
export default function NotFound() {
  return <NotFoundPage homeHref="/" />;
}

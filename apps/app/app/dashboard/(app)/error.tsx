"use client";

import { usePathname } from "next/navigation";
import { ErrorContent } from "../../error-content";
import { titleFor } from "../nav";

// Keeps the sidebar when a dashboard page fails (the layout is outside this boundary).
// Where the top bar names the page, that name is the h1 and the error's heading an h2.
export default function DashboardError(props: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const level = titleFor(usePathname()) ? 2 : 1;
  return <ErrorContent {...props} level={level} />;
}

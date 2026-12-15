"use client";

import { usePathname } from "next/navigation";
import { ErrorContent } from "../../error-content";
import { isActive, SETTINGS_HREF } from "../nav";

// Keeps the sidebar when a dashboard page fails (the layout is outside this boundary).
// The page's own header did not render, so the error's heading is the h1, except under
// Settings, whose layout keeps its "Settings" heading.
export default function DashboardError(props: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const level = isActive(SETTINGS_HREF, usePathname()) ? 2 : 1;
  return <ErrorContent {...props} level={level} />;
}

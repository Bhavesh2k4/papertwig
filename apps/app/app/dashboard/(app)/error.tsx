"use client";

import { ErrorContent } from "../../error-content";

// Keeps the sidebar when a dashboard page fails (the layout is outside this boundary).
export default function DashboardError(props: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <ErrorContent {...props} />;
}

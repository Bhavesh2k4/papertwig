"use client";

import { ErrorContent } from "../../error-content";
import { PageFrame } from "../page-frame";

// Keeps the sidebar and the top bar when a dashboard page fails (the layout is outside this
// boundary). The top bar's last crumb is the page's h1, so the error's heading is an h2.
export default function DashboardError(props: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <PageFrame>
      <ErrorContent {...props} level={2} />
    </PageFrame>
  );
}

"use client";

import { useEffect, useState } from "react";

// The address the visitor asked for, read in the browser (a not-found page has no
// request URL on the server). React escapes it. Shows nothing until hydration.
export function RequestedUrl() {
  const [url, setUrl] = useState("");
  useEffect(() => setUrl(`${window.location.host}${window.location.pathname}`), []);
  if (!url) return null;
  return (
    <p className="mt-6 inline-flex max-w-full flex-wrap items-center justify-center gap-x-2.5 gap-y-1 rounded-[14px] border-2 border-dashed border-input bg-card px-4 py-2 text-sm text-muted-foreground">
      <span className="font-semibold text-foreground">You asked for</span>
      <span className="font-mono text-[0.8125rem] break-all">{url}</span>
    </p>
  );
}

"use client";

import { useEffect, useState } from "react";

// The address the visitor asked for, read in the browser (a not-found page has no
// request URL on the server). React escapes it. Until then, or without scripts, "this address".
export function RequestedUrl() {
  const [url, setUrl] = useState("");
  useEffect(() => setUrl(`${window.location.host}${window.location.pathname}`), []);
  if (!url) return "this address";
  return <strong className="font-semibold break-words text-foreground">{url}</strong>;
}

"use client";

import { ErrorContent } from "./error-content";

export default function ErrorPage(props: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main>
      <ErrorContent {...props} />
    </main>
  );
}

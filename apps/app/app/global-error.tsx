"use client";

import "./globals.css";
import { ErrorContent } from "./error-content";

// Replaces the root layout when it fails, so it brings its own <html> and styles.
export default function GlobalError(props: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en" data-look="stone">
      <body>
        <title>Something went wrong · Papertwig</title>
        <main>
          <ErrorContent {...props} />
        </main>
      </body>
    </html>
  );
}

import { LogoMark } from "@papertwig/ui/marks";
import type * as React from "react";

// Shared body of the error and not-found pages: quiet, one heading, one main action.
// `level` 2 inside the dashboard shell, whose top bar holds the page's h1.
export function StatusPanel({
  title,
  level = 1,
  children,
  actions,
}: {
  title: string;
  level?: 1 | 2;
  children: React.ReactNode;
  actions: React.ReactNode;
}) {
  const Heading = level === 1 ? "h1" : "h2";
  return (
    <div className="mx-auto grid w-full max-w-md justify-items-center gap-4 px-4 py-16 text-center">
      <LogoMark size={40} />
      <Heading className="font-display text-title font-extrabold">{title}</Heading>
      <div className="grid gap-2 text-sm text-muted-foreground">{children}</div>
      <div className="mt-2 flex flex-wrap justify-center gap-2">{actions}</div>
    </div>
  );
}

import { LogoMark } from "@papertwig/ui/marks";
import type * as React from "react";

// Shared body of the error and not-found pages: quiet, one heading, one main action.
export function StatusPanel({
  title,
  children,
  actions,
}: {
  title: string;
  children: React.ReactNode;
  actions: React.ReactNode;
}) {
  return (
    <div className="mx-auto grid w-full max-w-md justify-items-center gap-4 px-4 py-16 text-center">
      <LogoMark size={40} />
      <h1 className="font-display text-title font-extrabold">{title}</h1>
      <div className="grid gap-2 text-sm text-muted-foreground">{children}</div>
      <div className="mt-2 flex flex-wrap justify-center gap-2">{actions}</div>
    </div>
  );
}

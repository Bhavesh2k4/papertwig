"use client";

import { cn } from "@papertwig/ui/lib/utils";
import { createContext, type ReactNode, useContext } from "react";

/** Whether this person may change the plan (core canManageWorkspace). */
const OwnerContext = createContext(false);
export const OwnerProvider = OwnerContext.Provider;

const tag = "rounded-sm border px-1.5 text-[0.6875rem] leading-[1.125rem] whitespace-nowrap";

/** A small tag beside a setting's name, such as "Coming soon". */
export function Tag({ children }: { children: ReactNode }) {
  return <span className={cn(tag, "border-border text-muted-foreground")}>{children}</span>;
}

/**
 * Beside a setting the plan lacks: "Upgrade", to where the plans are compared. Only the owner can
 * change the plan, so a member reads "Paid plans"; `inline`, in a sentence that already says so,
 * they see nothing. A plain link, not the router's: leaving still warns about unsaved changes.
 */
export function UpgradeTag({ feature, inline = false }: { feature: string; inline?: boolean }) {
  const owner = useContext(OwnerContext);
  if (!owner) return inline ? null : <Tag>Paid plans</Tag>;
  return (
    <a
      href="/dashboard/settings/plan"
      aria-label={`Upgrade for ${feature}`}
      className={cn(
        "relative font-medium text-foreground outline-none after:absolute after:-inset-2 focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:after:-inset-3.5",
        inline
          ? "rounded-sm underline underline-offset-4"
          : cn(tag, "border-input hover:bg-accent"),
      )}
    >
      Upgrade
    </a>
  );
}

"use client";

import { Button } from "@papertwig/ui/components/button";
import { XIcon } from "lucide-react";
import { useState, useTransition } from "react";
import { removeInviteAction } from "./invite-actions";

/** Takes back an invite that never went out. */
export function RemoveInvite({
  projectId,
  id,
  email,
}: {
  projectId: string;
  id: string;
  email: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      {error ? (
        <span role="alert" className="text-[0.8125rem] text-destructive">
          {error}
        </span>
      ) : null}
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Remove ${email}`}
        title="Remove"
        disabled={pending}
        onClick={() =>
          start(async () =>
            setError(
              await removeInviteAction({ projectId, id }).catch(
                () => "That did not work. Try again.",
              ),
            ),
          )
        }
      >
        <XIcon aria-hidden />
      </Button>
    </>
  );
}

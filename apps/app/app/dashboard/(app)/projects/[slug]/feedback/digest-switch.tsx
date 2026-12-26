"use client";

import { Switch } from "@papertwig/ui/components/switch";
import { type ReactNode, useState } from "react";
import { saveDigestsAction } from "./actions";
import { PROBLEM, useSave } from "./use-save";

/** The weekly email's switch, saved when pressed, with when it goes beside it. */
export function DigestSwitch({
  projectId,
  on,
  allowed,
  children,
}: {
  projectId: string;
  on: boolean;
  /** A paid plan; else it can only be switched off. */
  allowed: boolean;
  children: ReactNode;
}) {
  const [now, setNow] = useState(on);
  const { save, pending, error } = useSave();
  const press = (next: boolean) => {
    setNow(next);
    save(
      saveDigestsAction,
      { projectId, digestsOn: next ? "on" : "" },
      (ok) => ok || setNow(!next),
    );
  };
  return (
    <div className="grid gap-2">
      <div className="flex items-start gap-3">
        <Switch
          aria-label="Weekly email"
          checked={now}
          disabled={pending || (!allowed && !now)}
          onCheckedChange={press}
        />
        {children}
      </div>
      {error ? (
        <p role="alert" className={PROBLEM}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

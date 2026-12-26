import { Button } from "@papertwig/ui/components/button";
import type { ReactNode } from "react";

// What an email's unsubscribe link opens, for a board's updates and for invites to leave a
// testimonial. Opening it changes nothing (mail scanners fetch links): its button posts to the
// confirm route (lib/unsubscribe.ts), which comes back here with what happened.

export function UnsubscribePage({
  state,
  project,
  ask,
  done,
  action,
  back,
}: {
  state: "ask" | "done" | "invalid";
  project: string;
  /** What stops, before and after. */
  ask: string;
  done: string;
  /** Where the button posts. */
  action: string;
  back?: ReactNode;
}) {
  if (state === "done")
    return (
      <Frame title="You're unsubscribed">
        <p className="text-lg text-muted-foreground">{done}</p>
        {back}
      </Frame>
    );
  if (state === "invalid")
    return (
      <Frame title="This link isn't valid">
        <p className="text-lg text-muted-foreground">
          Use the unsubscribe link from the latest email you got from {project}.
        </p>
        {back}
      </Frame>
    );
  return (
    <Frame title={`Stop emails from ${project}?`}>
      <p className="text-lg text-muted-foreground">{ask}</p>
      <form method="post" action={action}>
        <input type="hidden" name="List-Unsubscribe" value="One-Click" />
        <Button type="submit" size="lg">
          Unsubscribe
        </Button>
      </form>
    </Frame>
  );
}

function Frame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-card px-6 py-12">
      <div className="grid w-full max-w-[560px] gap-6">
        <h1 className="text-[1.75rem] leading-tight font-medium tracking-[-0.015em] break-words">
          {title}
        </h1>
        {children}
      </div>
    </main>
  );
}

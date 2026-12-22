import { launcherSnippet } from "@papertwig/core/embed-snippet";
import { CopyButton } from "../../../../copy-button";

// Feedback › Settings › Add to your site (Phase 7 slice 9): the code that puts the feedback
// launcher, a "What's new" button with the latest posts and top ideas, on the owner's own
// site (apps/widget). Every plan has it.

export function LauncherSettings({ boardUrl }: { boardUrl: string }) {
  const code = launcherSnippet(new URL(boardUrl).origin);
  return (
    <section
      aria-labelledby="launcher-heading"
      className="grid gap-4 rounded-xl border border-border bg-card p-[18px]"
    >
      <div className="grid gap-1">
        <h2 id="launcher-heading" className="font-semibold">
          Add to your site
        </h2>
        <p className="text-sm text-muted-foreground">
          A "What's new" button in the corner of your site, with your latest updates and top ideas.
          A dot shows when there's a post someone hasn't seen. It shows only while the board is on.
        </p>
      </div>
      <div className="grid gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium">Paste before the closing body tag</span>
          <CopyButton value={code} label="Copy the code for your site" />
        </div>
        <pre
          className="overflow-x-auto rounded-lg border border-input bg-background px-3 py-2 font-mono text-xs leading-relaxed"
          data-testid="launcher-snippet"
        >
          <code>{code}</code>
        </pre>
      </div>
    </section>
  );
}

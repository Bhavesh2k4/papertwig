// The create dialog's live preview (decorative): the form's page in a small browser window
// on a dotted tile, as on "New project". Its address and name follow what is typed; a
// waitlist shows the two questions it starts with, a blank form an empty first step.
export function FormPreview({
  name,
  address,
  waitlist,
  className,
}: {
  name: string;
  address: React.ReactNode;
  waitlist: boolean;
  className?: string;
}) {
  const field = "h-8 rounded-lg border border-border bg-background";
  return (
    <div
      aria-hidden
      data-tool="forms"
      className={`relative overflow-hidden rounded-xl bg-canvas bg-[radial-gradient(var(--border)_1px,transparent_1.3px)] bg-size-[16px_16px] ${className ?? ""}`}
    >
      <div className="absolute inset-x-6 top-10 -bottom-8 rounded-xl bg-card shadow-auth-sheet lg:inset-x-10">
        <div className="flex h-9 items-center gap-1 border-b border-divider pr-3 pl-3">
          <span className="size-1.5 shrink-0 rounded-full bg-border" />
          <span className="size-1.5 shrink-0 rounded-full bg-border" />
          <span className="mr-2 ml-1.5 flex h-6 min-w-0 flex-1 items-center justify-center rounded-md bg-muted px-2 font-mono text-[0.6875rem]">
            {address}
          </span>
        </div>
        <div className="grid gap-3.5 px-6 py-5">
          <span className="w-fit rounded-full bg-muted px-2 py-0.5 text-[0.6875rem] font-medium text-muted-foreground">
            Draft · only you can see it
          </span>
          {name ? (
            <p className="truncate font-display text-[1.375rem] leading-tight font-extrabold tracking-[-0.03em]">
              {name}
            </p>
          ) : (
            <span className="my-1 h-5 w-2/5 rounded bg-border" />
          )}
          {waitlist ? (
            <>
              <span className="grid gap-1.5">
                <span className="text-[0.8125rem] font-medium">What's your email?</span>
                <span className={field} />
              </span>
              <span className="grid gap-1.5">
                <span className="text-[0.8125rem] font-medium">What's your name?</span>
                <span className={field} />
              </span>
            </>
          ) : (
            <span className="grid h-[72px] place-items-center rounded-lg border border-dashed border-border text-[0.8125rem] text-subtle-foreground">
              Your questions go here
            </span>
          )}
          <span className="flex h-9 w-fit items-center rounded-lg bg-tool px-4 text-[0.8125rem] font-semibold text-tool-foreground">
            {waitlist ? "Join the waitlist" : "Next"}
          </span>
        </div>
      </div>
    </div>
  );
}

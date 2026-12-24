import type { ReactNode } from "react";

export const fieldLook =
  "h-9 rounded-sm border border-input bg-card px-2.5 text-[0.8125rem] outline-none placeholder:text-subtle-foreground focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-destructive";

/**
 * One setting: its name, a note under it if the name does not say it all, and its control beside
 * them, or under them when there is no room. The control points at the note with `noteId`.
 */
export function SettingRow({
  label,
  htmlFor,
  note,
  noteId,
  tag,
  control,
  children,
}: {
  label: string;
  htmlFor?: string;
  note?: string;
  noteId?: string;
  tag?: string;
  control?: ReactNode;
  /** What opens under it. */
  children?: ReactNode;
}) {
  return (
    <div className="grid gap-3 border-border px-5 py-4 not-last:border-b">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-[1_1_12rem]">
          <span className="flex flex-wrap items-center gap-x-2 text-sm font-medium">
            {htmlFor ? <label htmlFor={htmlFor}>{label}</label> : label}
            {tag ? (
              <span className="rounded-sm border border-border px-1.5 text-[0.6875rem] font-normal text-muted-foreground">
                {tag}
              </span>
            ) : null}
          </span>
          {note ? (
            <p id={noteId} className="mt-0.5 text-[0.8125rem] text-muted-foreground">
              {note}
            </p>
          ) : null}
        </div>
        {control}
      </div>
      {children}
    </div>
  );
}

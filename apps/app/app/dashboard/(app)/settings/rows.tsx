// Settings pieces: a small label over a white card of rows, each row a title (and a line
// about it) on the left and its value or control on the right. Rows wrap on narrow
// screens. A divider, inset from the left, sits between rows. No "use client": server
// pages and client forms both use these.

export const rowClass =
  "relative flex min-h-14 flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-2.5 [&+&]:before:absolute [&+&]:before:top-0 [&+&]:before:right-0 [&+&]:before:left-4 [&+&]:before:h-px [&+&]:before:bg-divider";

export function Group({
  label,
  danger,
  children,
}: {
  label?: string;
  danger?: boolean;
  children: React.ReactNode;
}) {
  const card = `rounded-xl border bg-card ${danger ? "border-destructive/25" : "border-border"}`;
  if (!label) return <div className={card}>{children}</div>;
  const id = `group-${label.toLowerCase().replace(/[^a-z]+/g, "-")}`;
  return (
    <section aria-labelledby={id} className="grid min-w-0 content-start gap-2">
      <h2 id={id} className="px-0.5 text-[0.8125rem] font-medium text-muted-foreground">
        {label}
      </h2>
      <div className={card}>{children}</div>
    </section>
  );
}

export function Row({
  title,
  description,
  children,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className={rowClass}>
      <div className="grid min-w-0 gap-0.5">
        <div className="text-sm font-medium">{title}</div>
        {description ? (
          <p className="text-[0.8125rem] text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {children}
    </div>
  );
}

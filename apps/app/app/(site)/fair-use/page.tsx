import { RESPONSE_EMAILS_PER_HOUR } from "@papertwig/core";
import { MAX_WORKSPACES, PLANS } from "@papertwig/core/plans";
import { HIDDEN_TESTIMONIALS_MAX } from "@papertwig/core/release";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@papertwig/ui/components/table";
import type { Metadata } from "next";
import { EMAIL_ROWS, type FairUseRow, LIMIT_ROWS } from "@/lib/fair-use.ts";
import { count, PLAN_ORDER } from "@/lib/plan-compare.ts";
import { SUPPORT_EMAIL } from "../../site-footer";
import { Inline, List, Mail, Section } from "../legal";

// Fair use (owner, 2026-12-24): what the pricing cards leave out, and what happens past a
// limit. Linked from the pricing page and Settings › Plan and usage. Numbers from plans.ts.
export const metadata: Metadata = { title: "Fair use" };

export default function FairUse() {
  const { pro } = PLANS;
  return (
    <main className="mx-auto grid max-w-2xl gap-8 px-6 pt-6 pb-16">
      <header className="grid gap-2">
        <h1 className="text-3xl font-semibold">Fair use</h1>
        <p className="text-muted-foreground">
          The limits that aren't on the <Inline href="/pricing">pricing page</Inline>, and what
          happens when you pass one.
        </p>
      </header>

      <Section title="Past a limit">
        <List>
          <li>
            <strong>Views:</strong> your pages and widgets never go down.
          </li>
          <li>
            <strong>Responses:</strong> your forms stay open and visitors see no difference. On Free
            and Starter the extra ones are saved but locked, and unlock when you upgrade. On{" "}
            {pro.name} you see them all.
          </li>
          <li>
            <strong>Too many extra responses:</strong> your forms stop accepting new ones at the
            number below. They open again when you upgrade, or on {pro.name} next month.
          </li>
          <li>
            <strong>Testimonials:</strong> extra ones are kept hidden, up to{" "}
            {count(HIDDEN_TESTIMONIALS_MAX)}. They show when you upgrade or delete others.
          </li>
        </List>
        <p>
          Over {count(pro.limits.responses)} responses every month? Write to{" "}
          <Mail to={SUPPORT_EMAIL} /> for custom pricing.
        </p>
      </Section>

      <Section title="Limits">
        <PlanTable caption="Fair use limits on each plan" rows={LIMIT_ROWS} />
        <p>
          You can own up to {MAX_WORKSPACES} workspaces on every plan. A plan's limits cover all of
          them together.
        </p>
      </Section>

      <Section title="Who gets emails">
        <PlanTable caption="Emails sent on each plan" rows={EMAIL_ROWS} />
        <p>
          To stop spam, your email on every response and the thank-yous stop for a form past{" "}
          {RESPONSE_EMAILS_PER_HOUR} responses in an hour. The same person gets at most one
          thank-you a day from a form.
        </p>
        <p>
          Your email on every response also stops for the rest of the month once you pass your
          plan's responses.
        </p>
      </Section>
    </main>
  );
}

function PlanTable({ caption, rows }: { caption: string; rows: readonly FairUseRow[] }) {
  return (
    <Table>
      <caption className="sr-only">{caption}</caption>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-0">
            <span className="sr-only">What</span>
          </TableHead>
          {PLAN_ORDER.map((key) => (
            <TableHead key={key} scope="col" className="text-right">
              {PLANS[key].name}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.label}>
            <TableHead scope="row" className="h-auto py-2 pl-0 font-normal whitespace-normal">
              {row.label}
            </TableHead>
            {PLAN_ORDER.map((key, i) => (
              <TableCell key={key} className="text-right whitespace-normal tabular-nums">
                {row.values[i]}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

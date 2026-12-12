import type { Leader } from "@papertwig/db/waitlist-owner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@papertwig/ui/components/table";

// The waitlist's top referrers: most friends counted, then most still to confirm, then who
// joined first. Refused referrals (own inbox, disposable domains) are in neither count.
export function Leaderboard({ leaders }: { leaders: Leader[] }) {
  return (
    <section aria-labelledby="leaders-title" className="grid content-start gap-3">
      <h3 id="leaders-title" className="font-display text-lg font-bold">
        Top referrers
      </h3>
      {leaders.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No referrals yet. When someone joins through a member's link, that member shows up here.
        </p>
      ) : (
        <Table aria-labelledby="leaders-title">
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">#</TableHead>
              <TableHead>Email</TableHead>
              <TableHead className="text-right">Counted</TableHead>
              <TableHead className="text-right">To confirm</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {leaders.map((l, i) => (
              <TableRow key={l.id}>
                <TableCell className="tabular-nums">{i + 1}</TableCell>
                <TableCell className="max-w-64 truncate" title={l.email}>
                  {l.email}
                </TableCell>
                <TableCell className="text-right tabular-nums">{l.counted}</TableCell>
                <TableCell className="text-right tabular-nums">{l.pending}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  );
}

import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { assertLocalDatabaseUrl } from "./local.ts";
import { member, organization, user } from "./schema/auth.ts";

// Two users, each owning one workspace, so later slices can test that A cannot reach B.
// Reserved .test addresses: these are fake local accounts, never shown as customers.
export const seedAccounts = [
  { name: "Seed User A", email: "seed-a@example.test", workspace: "Workspace A", slug: "seed-a" },
  { name: "Seed User B", email: "seed-b@example.test", workspace: "Workspace B", slug: "seed-b" },
] as const;

// Safe to run again: rows are matched on email, slug and (workspace, user).
export async function seed(databaseUrl: string): Promise<void> {
  assertLocalDatabaseUrl(databaseUrl);
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await drizzle(client).transaction(async (tx) => {
      for (const account of seedAccounts) {
        const [u] = await tx
          .insert(user)
          .values({ id: uuidv7(), name: account.name, email: account.email, emailVerified: true })
          .onConflictDoUpdate({ target: user.email, set: { name: account.name } })
          .returning({ id: user.id });
        const [org] = await tx
          .insert(organization)
          .values({
            id: uuidv7(),
            name: account.workspace,
            slug: account.slug,
            createdAt: new Date(),
          })
          .onConflictDoUpdate({ target: organization.slug, set: { name: account.workspace } })
          .returning({ id: organization.id });
        if (!u || !org) throw new Error("Seed insert returned no row");
        const existing = await tx
          .select({ id: member.id })
          .from(member)
          .where(and(eq(member.organizationId, org.id), eq(member.userId, u.id)));
        if (existing.length === 0) {
          await tx.insert(member).values({
            id: uuidv7(),
            organizationId: org.id,
            userId: u.id,
            role: "owner",
            createdAt: new Date(),
          });
        }
      }
    });
  } finally {
    await client.end();
  }
}

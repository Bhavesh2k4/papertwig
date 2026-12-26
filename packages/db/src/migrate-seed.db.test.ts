import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadScriptsEnv } from "../scripts/env.ts";
import { runMigrations } from "./migrate.ts";
import { seed, seedAccounts } from "./seed.ts";

// Runs against a throwaway database on the local Docker server (pnpm db:up), so the
// development data is never touched. Needs secrets/.env.
const baseUrl = loadScriptsEnv().DATABASE_URL;
const testDb = `papertwig_test_${uuidv7().replaceAll("-", "")}`;
const testUrl = withDatabase(baseUrl, testDb);

function withDatabase(url: string, name: string): string {
  const u = new URL(url);
  u.pathname = `/${name}`;
  return u.toString();
}

async function query<T>(url: string, sql: string): Promise<T[]> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    return (await client.query(sql)).rows as T[];
  } finally {
    await client.end();
  }
}

beforeAll(async () => {
  await query(baseUrl, `create database "${testDb}"`);
});

afterAll(async () => {
  await query(baseUrl, `drop database if exists "${testDb}" with (force)`);
});

describe("migrations and seed on local Postgres", () => {
  it("runs on Postgres 18", async () => {
    const [row] = await query<{ server_version_num: string }>(testUrl, "show server_version_num");
    expect(Number(row?.server_version_num)).toBeGreaterThanOrEqual(180000);
  });

  it("applies migrations once; a second run applies nothing", async () => {
    await runMigrations(testUrl);
    const count = "select count(*)::int as n from drizzle.__drizzle_migrations";
    const [first] = await query<{ n: number }>(testUrl, count);
    await runMigrations(testUrl);
    const [second] = await query<{ n: number }>(testUrl, count);
    expect(first?.n).toBeGreaterThan(0);
    expect(second?.n).toBe(first?.n);
  });

  it("creates the auth tables with time-zone timestamps", async () => {
    const tables = await query<{ table_name: string }>(
      testUrl,
      "select table_name from information_schema.tables where table_schema = 'public' order by 1",
    );
    expect(tables.map((t) => t.table_name)).toEqual([
      "account",
      "account_usage",
      "billing_customer",
      "billing_event",
      "board",
      "changelog_notice",
      "changelog_post",
      "changelog_post_idea",
      "comment",
      "custom_domain",
      "email_code",
      "form",
      "form_theme",
      "form_version",
      "idea",
      "idea_category",
      "invitation",
      "jwks",
      "mcp_action",
      "mcp_call_daily",
      "mcp_confirmation",
      "mcp_connection_workspace",
      "member",
      "oauth_access_token",
      "oauth_client",
      "oauth_client_assertion",
      "oauth_client_resource",
      "oauth_consent",
      "oauth_refresh_token",
      "oauth_resource",
      "organization",
      "outbox",
      "payment_connection",
      "project",
      "project_star",
      "rate_limit",
      "session",
      "stats_daily",
      "submission",
      "submission_key",
      "subscription",
      "testimonial",
      "testimonial_invite",
      "testimonial_wall",
      "upload",
      "usage_counter",
      "user",
      "verification",
      "vote",
      "voter",
      "waitlist",
      "waitlist_entry",
      "webhook_delivery",
      "webhook_endpoint",
      "webhook_endpoint_form",
    ]);
    const naive = await query(
      testUrl,
      "select 1 from information_schema.columns where table_schema = 'public' and data_type = 'timestamp without time zone'",
    );
    expect(naive).toHaveLength(0);
  });

  it("seeds two workspaces with one owner each; a second run adds nothing", async () => {
    const counts = `select
      (select count(*)::int from "user") as users,
      (select count(*)::int from organization) as orgs,
      (select count(*)::int from member) as members`;
    await seed(testUrl);
    const [first] = await query(testUrl, counts);
    await seed(testUrl);
    const [second] = await query(testUrl, counts);
    expect(first).toEqual({ users: 2, orgs: 2, members: 2 });
    expect(second).toEqual(first);

    const owners = await query<{ email: string; slug: string; role: string }>(
      testUrl,
      `select u.email, o.slug, m.role from member m
       join "user" u on u.id = m.user_id join organization o on o.id = m.organization_id
       order by o.slug`,
    );
    expect(owners).toEqual(
      seedAccounts.map((a) => ({ email: a.email, slug: a.slug, role: "owner" })),
    );
  });

  it("refuses a non-local database before connecting", async () => {
    const remote = "postgres://u:p@db.example.com:5432/db";
    await expect(runMigrations(remote)).rejects.toThrow(/^Refusing to run/);
    await expect(seed(remote)).rejects.toThrow(/^Refusing to run/);
  });
});

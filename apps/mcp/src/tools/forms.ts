import type { McpServer } from "@modelcontextprotocol/server";
import { isLocked, PLANS } from "@papertwig/core";
import { ANALYTICS_RANGES, formFunnel, rangeStart } from "@papertwig/core/form-events";
import { SEARCH_MAX } from "@papertwig/core/inbox";
import { VISITOR_CONTENT_RULE } from "@papertwig/core/mcp";
import { answerCell, exportColumns } from "@papertwig/core/response-export";
import { getForm, listForms } from "@papertwig/db/form";
import { readFormStats, readLiveQuestions } from "@papertwig/db/form-stats";
import { listProjects } from "@papertwig/db/project";
import { findResponseExport } from "@papertwig/db/response-export";
import { listSubmissions, responseFileNames } from "@papertwig/db/submission";
import { readWaitlistPage } from "@papertwig/db/waitlist-owner";
import * as z from "zod";
import { memberOut, responseOut } from "../shape.ts";
import { notFound, result, type ToolContext, workspaceTool } from "../tool.ts";

// Read tools for projects, forms, responses and waitlists (Phase 8b slice 3). Each reads
// only through repository functions given the resolved workspace's id, so an id from
// another workspace reads as not found.

const FormArg = z.uuid().describe("The form's id from list_forms.");
const Days = z
  .literal(ANALYTICS_RANGES)
  .default(30)
  .describe("How many days, today included: 7, 30 or 90.");

/** The most responses or waitlist members one call returns. */
const PAGE_MAX = 100;

export function registerFormTools(server: McpServer, ctx: ToolContext): void {
  workspaceTool(
    server,
    ctx,
    "list_projects",
    {
      title: "List projects",
      description:
        "Lists the workspace's projects. A locked project (over the plan's limit) is still readable, but its forms take no responses.",
      scope: "read",
      readOnly: true,
      input: {},
    },
    async (workspace) => {
      const limit = PLANS[workspace.plan].limits.projects;
      const projects = await listProjects(workspace.id, await ctx.db());
      return result({
        projects: projects.map((p) => ({
          id: p.id,
          name: p.name,
          slug: p.slug,
          locked: isLocked(p.older, limit),
        })),
      });
    },
  );

  workspaceTool(
    server,
    ctx,
    "list_forms",
    {
      title: "List forms",
      description:
        "Lists the workspace's forms and waitlists, most recently changed first, optionally for one project.",
      scope: "read",
      readOnly: true,
      input: { project: z.uuid().optional().describe("Only this project's forms.") },
    },
    async (workspace, { project }) => {
      const forms = await listForms(workspace.id, await ctx.db());
      return result({
        forms: forms
          .filter((f) => project === undefined || f.projectId === project)
          .map((f) => ({
            id: f.id,
            name: f.name,
            kind: f.kind,
            status: f.status,
            project: { id: f.projectId, name: f.projectName },
            questions: f.questionCount,
            updatedAt: f.updatedAt.toISOString(),
          })),
      });
    },
  );

  workspaceTool(
    server,
    ctx,
    "get_form",
    {
      title: "Get a form",
      description:
        "One form's questions and settings as its builder's draft, and whether the live version matches it.",
      scope: "read",
      readOnly: true,
      input: { form: FormArg },
    },
    async (workspace, args) => {
      const form = await getForm(workspace.id, await ctx.db(), args.form);
      if (!form) return notFound("form");
      return result({
        id: form.id,
        name: form.name,
        kind: form.kind,
        status: form.status,
        project: { id: form.projectId, name: form.projectName },
        published: form.published,
        hasPassword: form.hasPassword,
        // update_form_draft takes it back, so a draft changed meanwhile isn't overwritten.
        revision: form.revision,
        draft: form.draft,
      });
    },
  );

  workspaceTool(
    server,
    ctx,
    "get_form_stats",
    {
      title: "Get form statistics",
      description:
        "A form's views, starts, completions and drop-off per question over the last days, as its Analytics tab shows them.",
      scope: "read",
      readOnly: true,
      input: { form: FormArg, days: Days },
    },
    async (workspace, args) => {
      const db = await ctx.db();
      const form = await getForm(workspace.id, db, args.form);
      if (!form) return notFound("form");
      // One after the other: the request has one connection.
      const questions = await readLiveQuestions(workspace.id, db, form.id);
      const days = await readFormStats(workspace.id, db, form.id, rangeStart(ctx.now(), args.days));
      return result({
        days: args.days,
        ...formFunnel(questions ? { questions } : null, days),
      });
    },
  );

  workspaceTool(
    server,
    ctx,
    "list_responses",
    {
      title: "List responses",
      description: `A form's responses in its Inbox, newest first: each answered question's label and the answer. Files come as names only. ${VISITOR_CONTENT_RULE}`,
      scope: "responses",
      readOnly: true,
      input: {
        form: FormArg,
        search: z.string().max(SEARCH_MAX).optional().describe("Only responses with this text."),
        before: z.uuid().optional().describe("The `next` value of the previous page."),
        limit: z.int().min(1).max(PAGE_MAX).default(20),
      },
    },
    async (workspace, args) => {
      const db = await ctx.db();
      const found = await findResponseExport(workspace.id, db, args.form);
      if (!found) return notFound("form");
      const page = await listSubmissions(workspace.id, db, {
        formId: found.id,
        view: "inbox",
        q: args.search ?? "",
        before: args.before,
        limit: args.limit,
      });
      if (!page) return notFound("form");
      const files = await responseFileNames(
        workspace.id,
        db,
        found.id,
        page.rows.map((r) => r.id),
      );
      const questions = exportColumns(found.versions).flatMap((c) =>
        c.kind === "question" ? [c.question] : [],
      );
      return result({
        form: { id: page.form.id, name: page.form.name },
        responses: page.rows.map((r) =>
          responseOut(
            r,
            questions.map((q) => ({
              question: q.label,
              text: answerCell(q, r.answers[q.id], files),
            })),
          ),
        ),
        next: page.next,
        hiddenOverPlan: page.hidden,
      });
    },
  );

  workspaceTool(
    server,
    ctx,
    "get_waitlist_summary",
    {
      title: "Get a waitlist summary",
      description:
        "A waitlist's signups and confirmed signups, and signups per day over the last days (from its analytics).",
      scope: "read",
      readOnly: true,
      input: { form: FormArg.describe("The waitlist's id from list_forms."), days: Days },
    },
    async (workspace, args) => {
      const db = await ctx.db();
      const page = await readWaitlistPage(workspace.id, db, {
        formId: args.form,
        limit: 0,
        leaders: 0,
      });
      if (!page) return notFound("waitlist");
      const days = await readFormStats(
        workspace.id,
        db,
        page.form.id,
        rangeStart(ctx.now(), args.days),
      );
      return result({
        waitlist: { id: page.form.id, name: page.form.name, live: page.form.live },
        joined: page.joined,
        confirmed: page.confirmed,
        signupsPerDay: days.map((d) => ({ day: d.day, signups: d.completions })),
      });
    },
  );

  workspaceTool(
    server,
    ctx,
    "list_waitlist_members",
    {
      title: "List waitlist members",
      description: `A waitlist's members in place order: email, whether confirmed, place and referrals. ${VISITOR_CONTENT_RULE}`,
      scope: "responses",
      readOnly: true,
      input: {
        form: FormArg.describe("The waitlist's id from list_forms."),
        after: z.int().min(0).optional().describe("The `next` value of the previous page."),
        limit: z.int().min(1).max(PAGE_MAX).default(50),
      },
    },
    async (workspace, args) => {
      const page = await readWaitlistPage(workspace.id, await ctx.db(), {
        formId: args.form,
        after: args.after,
        limit: args.limit,
        leaders: 0,
      });
      if (!page) return notFound("waitlist");
      return result({
        waitlist: { id: page.form.id, name: page.form.name },
        joined: page.joined,
        confirmed: page.confirmed,
        members: page.rows.map(memberOut),
        next: page.next,
      });
    },
  );
}

import type { McpServer } from "@modelcontextprotocol/server";
import { publishProblems } from "@papertwig/core";
import { BOARD_IDEA_STATUSES } from "@papertwig/core/feedback";
import { VISITOR_CONTENT_RULE, visitorContent } from "@papertwig/core/mcp";
import { testimonialTag } from "@papertwig/core/testimonial-organise";
import { setIdeaStatus } from "@papertwig/db/feedback";
import { getForm, publishForm } from "@papertwig/db/form";
import { getIdea } from "@papertwig/db/idea-owner";
import { getProject } from "@papertwig/db/project";
import {
  addTestimonialTag,
  chosenTestimonials,
  removeTestimonialTag,
} from "@papertwig/db/testimonial-decide";
import * as z from "zod";
import { askToConfirm, BAD_CODE, ConfirmArg, spendConfirmation, TWO_STEPS } from "../confirm.ts";
import { notFound, refusal, result, type ToolContext, workspaceTool } from "../tool.ts";

// Publish tools (Phase 8b slice 5, `publish` scope): changes the public sees, each behind
// the two-step confirmation (confirm.ts). Each checks what it can before giving a code, and
// again when the code comes back; the change itself is the dashboard's own repository call.

const problemList = (problems: readonly { path: (string | number)[]; message: string }[]) =>
  problems.map((p) => `- ${p.path.join(".") || "(form)"}: ${p.message}`).join("\n");

/** Approving a waiting idea or declining one stays in the app (an injection could push it). */
const OFF_BOARD = new Set(["pending", "declined"]);

export function registerPublishTools(server: McpServer, ctx: ToolContext): void {
  workspaceTool(
    server,
    ctx,
    "publish_form",
    {
      title: "Publish a form",
      description: `Publishes a form's draft as its new live version: visitors see it at once. ${TWO_STEPS}`,
      scope: "publish",
      readOnly: false,
      input: {
        form: z.uuid().describe("The form's id from list_forms."),
        revision: z.int().min(0).describe("The draft's revision, from get_form or the last save."),
        confirm: ConfirmArg,
      },
    },
    async (workspace, args) => {
      const db = await ctx.db();
      const form = await getForm(workspace.id, db, args.form);
      if (!form) return notFound("form");
      if (form.revision !== args.revision) {
        return refusal(
          `The draft changed since revision ${args.revision}. Call get_form to see it, then publish its revision.`,
        );
      }
      if (form.published?.upToDate) return refusal("The live form already matches the draft.");
      const problems = publishProblems(form.draft, form.slug, workspace.plan, form.kind);
      if (problems.length > 0) {
        return refusal(`This draft can't be published yet:\n${problemList(problems)}`);
      }
      if (args.confirm === undefined) {
        return askToConfirm(ctx, workspace, "publish_form", args, {
          form: { id: form.id, name: form.name, kind: form.kind },
          live: form.published ? `version ${form.published.number}` : "not published yet",
          becomes: `version ${(form.published?.number ?? 0) + 1}, with ${form.questionCount} questions`,
          effect: "Visitors see the new version at once.",
        });
      }
      if (
        !(await spendConfirmation(ctx, workspace, "publish_form", {
          ...args,
          confirm: args.confirm,
        }))
      ) {
        return BAD_CODE;
      }
      const done = await publishForm(workspace.id, db, await ctx.outboxKey(), workspace.plan, {
        id: form.id,
        revision: args.revision,
      });
      if (!done.ok && done.error === "invalid") {
        return refusal(`This draft can't be published yet:\n${problemList(done.problems)}`);
      }
      if (!done.ok && done.error === "conflict") {
        return refusal("The draft changed meanwhile. Nothing was published; call get_form again.");
      }
      if (!done.ok) return notFound("form");
      await ctx.enqueue([done.jobId]);
      await ctx.record(workspace, "publish_form", { form: form.id, version: done.number });
      return result({ published: { form: form.id, version: done.number } });
    },
  );

  workspaceTool(
    server,
    ctx,
    "set_idea_status",
    {
      title: "Move an idea on the roadmap",
      description: `Sets the status of an idea on a project's public board: open, planned, in progress or shipped. The board shows it at once, and the project's feedback webhooks are sent. Approving a waiting idea or declining one stays in Papertwig. ${TWO_STEPS} ${VISITOR_CONTENT_RULE}`,
      scope: "publish",
      readOnly: false,
      input: {
        project: z.uuid().describe("The project's id from list_projects."),
        idea: z.uuid().describe("The idea's id from list_ideas."),
        status: z.enum(BOARD_IDEA_STATUSES),
        confirm: ConfirmArg,
      },
    },
    async (workspace, args) => {
      const db = await ctx.db();
      const idea = await getIdea(workspace.id, db, args.project, args.idea);
      if (!idea) return notFound("idea");
      if (OFF_BOARD.has(idea.status)) {
        return refusal(
          `That idea is ${idea.status === "pending" ? "waiting for approval" : "declined"}, so it isn't on the board. Approving or declining ideas stays in Papertwig.`,
        );
      }
      if (idea.status === args.status) return refusal(`That idea is already ${args.status}.`);
      if (args.confirm === undefined) {
        return askToConfirm(ctx, workspace, "set_idea_status", args, {
          idea: { id: idea.id, title: visitorContent(idea.title), votes: idea.votes },
          from: idea.status,
          to: args.status,
          effect:
            "The public board shows the new status at once, and the project's feedback webhooks (if any) are sent.",
        });
      }
      const spend = { ...args, confirm: args.confirm };
      if (!(await spendConfirmation(ctx, workspace, "set_idea_status", spend))) return BAD_CODE;
      const done = await setIdeaStatus(
        workspace.id,
        db,
        await ctx.outboxKey(),
        args.project,
        idea.id,
        args.status,
      );
      if (!done.ok) return notFound("idea");
      await ctx.enqueue(done.jobIds);
      await ctx.record(workspace, "set_idea_status", {
        project: args.project,
        idea: idea.id,
        status: args.status,
      });
      return result({ idea: { id: idea.id, status: args.status } });
    },
  );

  workspaceTool(
    server,
    ctx,
    "tag_testimonials",
    {
      title: "Tag testimonials",
      description: `Adds a tag to, or removes one from, up to 100 of a project's testimonials (at most 10 tags each). Walls choose testimonials by tag, so changing an approved testimonial's tags can change what a public wall shows. ${TWO_STEPS}`,
      scope: "publish",
      readOnly: false,
      input: {
        project: z.uuid().describe("The project's id from list_projects."),
        testimonials: z.array(z.uuid()).min(1).max(100).describe("Ids from list_testimonials."),
        tag: testimonialTag,
        action: z.enum(["add", "remove"]),
        confirm: ConfirmArg,
      },
    },
    async (workspace, args) => {
      const db = await ctx.db();
      if (!(await getProject(workspace.id, db, args.project))) return notFound("project");
      const chosen = await chosenTestimonials(workspace.id, db, args.project, args.testimonials);
      if (chosen.found === 0) return refusal("None of those testimonials is in this project.");
      if (args.confirm === undefined) {
        return askToConfirm(ctx, workspace, "tag_testimonials", args, {
          action: args.action,
          tag: args.tag,
          testimonials: chosen.found,
          notFound: args.testimonials.length - chosen.found,
          approved: chosen.approved,
          effect:
            chosen.approved > 0
              ? "Walls that choose testimonials by this tag may show different ones."
              : "None is approved, so no wall changes.",
        });
      }
      const spend = { ...args, confirm: args.confirm };
      if (!(await spendConfirmation(ctx, workspace, "tag_testimonials", spend))) return BAD_CODE;
      const key = await ctx.outboxKey();
      if (args.action === "add") {
        const added = await addTestimonialTag(
          workspace.id,
          db,
          key,
          args.project,
          args.testimonials,
          args.tag,
        );
        await ctx.enqueue(added.jobIds);
        await ctx.record(workspace, "tag_testimonials", {
          project: args.project,
          tag: args.tag,
          action: "add",
          count: added.tagged,
        });
        return result({ tagged: added.tagged, alreadyFull: added.full });
      }
      const removed = await removeTestimonialTag(
        workspace.id,
        db,
        key,
        args.project,
        args.testimonials,
        args.tag,
      );
      await ctx.enqueue(removed.jobIds);
      await ctx.record(workspace, "tag_testimonials", {
        project: args.project,
        tag: args.tag,
        action: "remove",
        count: removed.untagged,
      });
      return result({ untagged: removed.untagged });
    },
  );
}

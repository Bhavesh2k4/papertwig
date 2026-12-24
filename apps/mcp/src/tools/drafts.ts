import type { McpServer } from "@modelcontextprotocol/server";
import {
  FORM_ERRORS,
  FormDraft,
  FormName,
  type FormProblem,
  publishProblems,
  refusedDraftProblems,
  SaveDraftInput,
} from "@papertwig/core";
import { POST_TAGS, PostInput } from "@papertwig/core/changelog";
import { FORM_TEMPLATES, templateForm } from "@papertwig/core/form-templates";
import { createPost, getPost, updatePostDraft } from "@papertwig/db/changelog";
import { createForm, getForm, saveDraft } from "@papertwig/db/form";
import type { Db } from "@papertwig/db/outbox";
import { getProject } from "@papertwig/db/project";
import type { ConnectionWorkspace } from "@papertwig/db/workspace";
import * as z from "zod";
import { notFound, refusal, result, type ToolContext, workspaceTool } from "../tool.ts";

// Draft tools (Phase 8b slice 4, `write` scope): form drafts and changelog drafts. Nothing
// here changes a live form or the public changelog, sends email or queues a job. Every
// input goes through the app's own schemas (the builder's SaveDraftInput, the changelog's
// PostInput), and a refused draft gets the builder's own problems.

const DRAFT_SHAPE =
  'The whole draft, in the shape get_form returns as `draft`: `layout` ("single", "steps" or "sections"), `questions` (each with a unique `id`, a `type`, a `label` and `required`; choice questions have `options`, each `{id, label}`), and optionally `sections`, `hiddenFields`, `variables`, `endings` and `settings`. Question types: short_text, long_text, email, phone, number, date, address, contact, single_choice, dropdown, multiple_choice, picture_choice, rating, opinion_scale, nps, slider, ranking, matrix, file_upload, signature, testimonial_consent. Example: {"layout":"single","questions":[{"id":"q1","type":"email","label":"Your email","required":true}]}. A draft with mistakes is refused with each problem\'s path.';

// The draft's schema is the builder's (FormDraft); as JSON Schema it would be megabytes
// (its logic rules nest), so the tools take an object and check it themselves.
const DraftArg = z.record(z.string(), z.unknown()).describe(DRAFT_SHAPE);

const PUBLISH_NOTE =
  "`blocksPublishing` lists what must change before the form can be published (empty when nothing); the draft is saved either way, as in the builder. Publishing happens in Papertwig.";

const NewDraft = z.object({ name: FormName, draft: FormDraft });

function refusedDraft(problems: readonly FormProblem[]) {
  const lines = problems.map((p) => `- ${p.path.join(".") || "(draft)"}: ${p.message}`);
  return refusal(`The draft was not saved. Fix these and try again:\n${lines.join("\n")}`);
}

/** The saved form, its revision and what stops it from being published. */
async function savedForm(workspace: ConnectionWorkspace, db: Db, id: string) {
  const form = await getForm(workspace.id, db, id);
  if (!form) return notFound("form");
  return result({
    form: { id: form.id, name: form.name, kind: form.kind, revision: form.revision },
    blocksPublishing: publishProblems(form.draft, form.slug, workspace.plan, form.kind),
  });
}

export function registerDraftTools(server: McpServer, ctx: ToolContext): void {
  workspaceTool(
    server,
    ctx,
    "create_form_draft",
    {
      title: "Create a form draft",
      description: `Creates a form, or a waitlist, as an unpublished draft in a project. A project has one waitlist at most. Without \`draft\` it starts from the template. ${PUBLISH_NOTE}`,
      scope: "write",
      readOnly: false,
      input: {
        project: z.uuid().describe("The project's id from list_projects."),
        name: z.string().describe("The form's name, as the dashboard shows it."),
        template: z.enum(FORM_TEMPLATES).default("blank").describe("What kind of form."),
        draft: DraftArg.optional(),
      },
    },
    async (workspace, args) => {
      const start = templateForm(args.template);
      const parsed = NewDraft.safeParse({ name: args.name, draft: args.draft ?? start.draft });
      if (!parsed.success) return refusedDraft(refusedDraftProblems(parsed.error));
      const db = await ctx.db();
      const made = await createForm(workspace.id, db, {
        projectId: args.project,
        name: parsed.data.name,
        kind: start.kind,
        draft: parsed.data.draft,
      });
      if (!made.ok && made.error === "waitlist_exists") {
        return refusal(
          `${FORM_ERRORS.waitlistExists} Its form id is ${made.id}: read it with get_form and change it with update_form_draft.`,
        );
      }
      if (!made.ok) return notFound("project");
      await ctx.record(workspace, "create_form_draft", { form: made.id });
      return savedForm(workspace, db, made.id);
    },
  );

  workspaceTool(
    server,
    ctx,
    "update_form_draft",
    {
      title: "Update a form draft",
      description: `Replaces a form's draft (and its name, if given). The live form doesn't change. Pass the \`revision\` from get_form or the last save: if the draft changed since, nothing is saved. ${PUBLISH_NOTE}`,
      scope: "write",
      readOnly: false,
      input: {
        form: z.uuid().describe("The form's id from list_forms."),
        revision: z.int().min(0).describe("The draft's revision you edited."),
        name: z.string().optional().describe("A new name; the current one when left out."),
        draft: DraftArg,
      },
    },
    async (workspace, args) => {
      const db = await ctx.db();
      const current = await getForm(workspace.id, db, args.form);
      if (!current) return notFound("form");
      const parsed = SaveDraftInput.safeParse({
        id: current.id,
        revision: args.revision,
        name: args.name ?? current.name,
        draft: args.draft,
      });
      if (!parsed.success) return refusedDraft(refusedDraftProblems(parsed.error));
      const saved = await saveDraft(workspace.id, db, parsed.data);
      if (!saved.ok && saved.error === "conflict") {
        return refusal(
          `The draft changed since revision ${args.revision}. Call get_form for the current draft and revision, then make your change again.`,
        );
      }
      if (!saved.ok) return notFound("form");
      await ctx.record(workspace, "update_form_draft", {
        form: current.id,
        revision: saved.revision,
      });
      return savedForm(workspace, db, current.id);
    },
  );

  workspaceTool(
    server,
    ctx,
    "create_changelog_draft",
    {
      title: "Create a changelog draft",
      description:
        "Drafts a changelog post (Markdown) for a project. It stays a draft: publishing, which can email voters, happens in Papertwig.",
      scope: "write",
      readOnly: false,
      input: {
        project: z.uuid().describe("The project's id from list_projects."),
        title: z.string(),
        body: z.string().describe("Markdown."),
        tags: z.array(z.enum(POST_TAGS)).optional(),
      },
    },
    async (workspace, args) => {
      const post = PostInput.safeParse({ ...args, tags: args.tags ?? [], slug: "", ideaIds: [] });
      if (!post.success) return refusedPost(post.error);
      const db = await ctx.db();
      if (!(await getProject(workspace.id, db, args.project))) return notFound("project");
      const made = await createPost(workspace.id, db, args.project, post.data);
      if (!made.ok && made.error === "not_found") {
        return refusal(
          "This project has no feedback board yet, so no changelog. Open its board in Papertwig (Project › Feedback) first.",
        );
      }
      if (!made.ok) return refusal("That post could not be saved. Try again.");
      await ctx.record(workspace, "create_changelog_draft", {
        project: args.project,
        post: made.id,
      });
      return result({ post: { id: made.id, slug: made.slug, status: "draft" } });
    },
  );

  workspaceTool(
    server,
    ctx,
    "update_changelog_draft",
    {
      title: "Update a changelog draft",
      description:
        "Changes a draft post's title, body or tags (only those given). A published post can't be changed here. Read the whole body with get_changelog_post first.",
      scope: "write",
      readOnly: false,
      input: {
        project: z.uuid().describe("The project's id from list_projects."),
        post: z.uuid().describe("The post's id from list_changelog_posts."),
        title: z.string().optional(),
        body: z.string().optional().describe("Markdown; replaces the whole body."),
        tags: z.array(z.enum(POST_TAGS)).optional(),
      },
    },
    async (workspace, args) => {
      const db = await ctx.db();
      const current = await getPost(workspace.id, db, args.project, args.post);
      if (!current) return notFound("changelog post");
      if (current.status === "published") return refusal(PUBLISHED);
      const post = PostInput.safeParse({
        title: args.title ?? current.title,
        body: args.body ?? current.bodyMd,
        tags: args.tags ?? current.tags,
        slug: "",
        ideaIds: [],
      });
      if (!post.success) return refusedPost(post.error);
      const saved = await updatePostDraft(workspace.id, db, args.project, args.post, post.data);
      if (!saved.ok && saved.error === "published") return refusal(PUBLISHED);
      if (!saved.ok) return notFound("changelog post");
      await ctx.record(workspace, "update_changelog_draft", {
        project: args.project,
        post: saved.id,
      });
      return result({ post: { id: saved.id, status: "draft" } });
    },
  );
}

const PUBLISHED =
  "That post is published, so it can't be changed here: a change shows on the public changelog at once. Edit it in Papertwig.";

function refusedPost(error: z.ZodError) {
  const lines = error.issues.map((i) => `- ${i.path.join(".") || "(post)"}: ${i.message}`);
  return refusal(`The post was not saved. Fix these and try again:\n${lines.join("\n")}`);
}

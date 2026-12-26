import type { McpServer } from "@modelcontextprotocol/server";
import { POST_BODY_MAX as BODY_MAX } from "@papertwig/core/changelog";
import { PUBLIC_IDEA_STATUSES } from "@papertwig/core/feedback";
import { VISITOR_CONTENT_RULE, visitorContent } from "@papertwig/core/mcp";
import { TESTIMONIAL_STATUSES } from "@papertwig/core/testimonial";
import { SEARCH_MAX, testimonialTag } from "@papertwig/core/testimonial-organise";
import { getPost, listPosts } from "@papertwig/db/changelog";
import { listIdeaComments } from "@papertwig/db/comment-owner";
import { listIdeas } from "@papertwig/db/feedback";
import { getIdea, listIdeaVoters } from "@papertwig/db/idea-owner";
import { getProject } from "@papertwig/db/project";
import { testimonialOverview } from "@papertwig/db/testimonial";
import * as z from "zod";
import {
  commentOut,
  ideaOut,
  NEEDS_RESPONSES,
  pageOf,
  postOut,
  testimonialOut,
  voterOut,
} from "../shape.ts";
import { notFound, personal, result, type ToolContext, workspaceTool } from "../tool.ts";

// Read tools for a project's feedback board, roadmap, changelog and testimonials (Phase 8b
// slice 3). Without the `responses` scope, the names and emails of idea authors,
// commenters and voters are left out, and testimonial authors are shown only once approved.

const ProjectArg = z.uuid().describe("The project's id from list_projects.");
const Offset = z.int().min(0).default(0).describe("The `next` value of the previous page.");

/** The most voters `get_idea` lists. */
const VOTERS_MAX = 500;

/** A note for answers that left personal data out. */
const notes = (ctx: ToolContext) => (personal(ctx) ? {} : { note: NEEDS_RESPONSES });

export function registerBoardTools(server: McpServer, ctx: ToolContext): void {
  workspaceTool(
    server,
    ctx,
    "list_ideas",
    {
      title: "List feedback ideas",
      description: `A project's feedback ideas, newest first: \`public\` (on the board), \`pending\` (waiting for approval) or \`declined\`. ${VISITOR_CONTENT_RULE}`,
      scope: "read",
      readOnly: true,
      input: {
        project: ProjectArg,
        group: z.enum(["public", "pending", "declined"]).default("public"),
        offset: Offset,
        limit: z.int().min(1).max(100).default(25),
      },
    },
    async (workspace, args) => {
      const db = await ctx.db();
      if (!(await getProject(workspace.id, db, args.project))) return notFound("project");
      const ideas = await listIdeas(workspace.id, db, args.project, args.group);
      const page = pageOf(ideas, args.offset, args.limit);
      return result({
        ideas: page.items.map((i) => ideaOut(i, personal(ctx))),
        next: page.next,
        ...notes(ctx),
      });
    },
  );

  workspaceTool(
    server,
    ctx,
    "get_idea",
    {
      title: "Get a feedback idea",
      description: `One idea with the official reply and its comments; with the \`responses\` scope, also who voted (the newest ${VOTERS_MAX}). ${VISITOR_CONTENT_RULE}`,
      scope: "read",
      readOnly: true,
      input: { project: ProjectArg, idea: z.uuid().describe("The idea's id from list_ideas.") },
    },
    async (workspace, args) => {
      const db = await ctx.db();
      const found = await getIdea(workspace.id, db, args.project, args.idea);
      if (!found) return notFound("idea");
      const comments = await listIdeaComments(workspace.id, db, args.project, found.id);
      const mine = personal(ctx);
      const who = mine
        ? await listIdeaVoters(workspace.id, db, args.project, found.id, {
            q: "",
            page: 1,
            size: VOTERS_MAX,
          })
        : null;
      return result({
        idea: ideaOut(found, mine),
        reply: found.reply ? { text: found.reply.text, at: found.reply.at.toISOString() } : null,
        comments: comments.map((c) => commentOut(c, mine)),
        ...(who ? { voters: who.voters.map(voterOut) } : notes(ctx)),
      });
    },
  );

  workspaceTool(
    server,
    ctx,
    "get_roadmap",
    {
      title: "Get the roadmap",
      description: `A project's public ideas grouped by status (open, planned, in progress, shipped), each with its votes. ${VISITOR_CONTENT_RULE}`,
      scope: "read",
      readOnly: true,
      input: { project: ProjectArg },
    },
    async (workspace, args) => {
      const db = await ctx.db();
      if (!(await getProject(workspace.id, db, args.project))) return notFound("project");
      const ideas = await listIdeas(workspace.id, db, args.project, "public");
      const roadmap = Object.fromEntries(
        PUBLIC_IDEA_STATUSES.map((status) => [
          status,
          ideas
            .filter((i) => i.status === status)
            .map((i) => ({ id: i.id, title: visitorContent(i.title), votes: i.votes })),
        ]),
      );
      return result({ roadmap });
    },
  );

  workspaceTool(
    server,
    ctx,
    "list_changelog_posts",
    {
      title: "List changelog posts",
      description:
        "A project's changelog posts, drafts and published, newest first. A long body is cut (`truncated`).",
      scope: "read",
      readOnly: true,
      input: { project: ProjectArg, offset: Offset, limit: z.int().min(1).max(50).default(10) },
    },
    async (workspace, args) => {
      const db = await ctx.db();
      if (!(await getProject(workspace.id, db, args.project))) return notFound("project");
      const page = pageOf(await listPosts(workspace.id, db, args.project), args.offset, args.limit);
      return result({ posts: page.items.map((p) => postOut(p)), next: page.next });
    },
  );

  workspaceTool(
    server,
    ctx,
    "get_changelog_post",
    {
      title: "Get a changelog post",
      description: "One changelog post with its whole body, to read before editing a draft.",
      scope: "read",
      readOnly: true,
      input: {
        project: ProjectArg,
        post: z.uuid().describe("The post's id from list_changelog_posts."),
      },
    },
    async (workspace, args) => {
      const post = await getPost(workspace.id, await ctx.db(), args.project, args.post);
      if (!post) return notFound("changelog post");
      return result({ post: postOut(post, BODY_MAX) });
    },
  );

  workspaceTool(
    server,
    ctx,
    "list_testimonials",
    {
      title: "List testimonials",
      description: `A project's newest testimonials (up to 100) of one status, optionally matching words, a least rating or a tag. ${VISITOR_CONTENT_RULE}`,
      scope: "read",
      readOnly: true,
      input: {
        project: ProjectArg,
        status: z.enum(TESTIMONIAL_STATUSES).default("approved"),
        search: z.string().max(SEARCH_MAX).optional().describe("Words, a name or a role."),
        rating: z.int().min(1).max(5).optional().describe("This many stars and up."),
        tag: testimonialTag.optional(),
      },
    },
    async (workspace, args) => {
      const overview = await testimonialOverview(workspace.id, await ctx.db(), args.project, {
        show: args.status,
        q: args.search?.trim() ?? "",
        rating: args.rating,
        tag: args.tag,
      });
      if (!overview) return notFound("project");
      const mine = personal(ctx);
      return result({
        collecting: overview.open,
        counts: overview.counts,
        testimonials: overview.testimonials.map((t) => testimonialOut(t, mine)),
        tags: overview.tags,
        ...(mine || args.status === "approved" ? {} : notes(ctx)),
      });
    },
  );
}

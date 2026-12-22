"use client";

import {
  POST_BODY_MAX,
  POST_SLUG_MAX,
  POST_TAGS,
  POST_TITLE_MAX,
  type PostTag,
  postSlug,
  TAG_LABELS,
} from "@papertwig/core/changelog";
import { Button } from "@papertwig/ui/components/button";
import { Checkbox } from "@papertwig/ui/components/checkbox";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@papertwig/ui/components/tabs";
import { Textarea } from "@papertwig/ui/components/textarea";
import { PostBody } from "@papertwig/ui/post-body";
import { type ReactNode, useActionState, useId, useState, useTransition } from "react";
import { FormError } from "../../../../form-error";
import { initialState } from "../../../../form-state";
import {
  deletePostAction,
  previewPostAction,
  savePostAction,
  unpublishPostAction,
} from "./changelog-actions";
import { type PickableIdea, ShippedIdeas } from "./changelog-ideas";
import { FieldError } from "./idea-forms";

// The changelog post editor (Phase 7 slice 6): title, address, tags and a Markdown body
// with a Preview tab, then Save draft and Publish; a published post saves in place, and can
// go back to a draft or be deleted. The address is suggested from the title until the post
// is first published, then fixed so links to it keep working. Slice 7: the ideas it shipped
// (changelog-ideas.tsx).

export type EditedPost = {
  id: string;
  title: string;
  slug: string;
  bodyMd: string;
  tags: PostTag[];
  status: "draft" | "published";
  /** Ever published: its address is fixed. */
  dated: boolean;
};

type Ids = { projectId: string; projectSlug: string; postId?: string | undefined };

function Hidden({ projectId, projectSlug, postId }: Ids) {
  return (
    <>
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="projectSlug" value={projectSlug} />
      {postId ? <input type="hidden" name="postId" value={postId} /> : null}
    </>
  );
}

export function PostEditor({
  projectId,
  projectSlug,
  changelogUrl,
  post,
  justSaved,
  ideas,
  linked,
  notice,
}: Omit<Ids, "postId"> & {
  changelogUrl: string;
  post: EditedPost | null;
  justSaved: boolean;
  ideas: PickableIdea[];
  linked: string[];
  notice: ReactNode;
}) {
  const [state, action, pending] = useActionState(savePostAction, initialState);
  const [title, setTitle] = useState(post?.title ?? "");
  const [slug, setSlug] = useState(post && !post.dated ? post.slug : "");
  const [body, setBody] = useState(post?.bodyMd ?? "");
  const [tags, setTags] = useState<PostTag[]>(post?.tags ?? []);
  const [preview, setPreview] = useState<string | null>(null);
  const [previewing, startPreview] = useTransition();
  const id = useId();
  const fields = state.status === "error" ? state.fields : undefined;
  const published = post?.status === "published";
  const shownSlug = post?.dated ? post.slug : slug || postSlug(title);

  function showPreview() {
    startPreview(async () => {
      const result = await previewPostAction(body);
      setPreview(result?.html ?? null);
    });
  }

  return (
    <div className="grid gap-5">
      <form action={action} className="grid gap-5">
        <FormError message={state.message} />
        <Hidden projectId={projectId} projectSlug={projectSlug} postId={post?.id} />

        <div className="grid gap-2">
          <Label htmlFor={`${id}-title`}>Title</Label>
          <Input
            id={`${id}-title`}
            name="title"
            required
            maxLength={POST_TITLE_MAX}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Dark mode is here"
            aria-invalid={fields?.title ? true : undefined}
            aria-describedby={fields?.title ? `${id}-title-error` : undefined}
          />
          <FieldError id={`${id}-title-error`} error={fields?.title} />
        </div>

        <div className="grid gap-2">
          {post?.dated ? (
            <>
              <p className="text-sm font-medium">Address</p>
              <p className="text-sm break-all text-muted-foreground">
                {changelogUrl}/{post.slug}
                <span className="block text-xs">Fixed once published, so links keep working.</span>
              </p>
            </>
          ) : (
            <>
              <Label htmlFor={`${id}-slug`}>Address</Label>
              <div className="flex min-w-0 items-center gap-1.5">
                <span className="shrink-0 font-mono text-[0.8125rem] text-muted-foreground">
                  /changelog/
                </span>
                <Input
                  id={`${id}-slug`}
                  name="slug"
                  maxLength={POST_SLUG_MAX}
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder={postSlug(title)}
                  className="font-mono"
                  aria-invalid={fields?.slug ? true : undefined}
                  aria-describedby={`${id}-slug-hint${fields?.slug ? ` ${id}-slug-error` : ""}`}
                />
              </div>
              <p id={`${id}-slug-hint`} className="text-xs text-muted-foreground">
                Left empty, it's made from the title: /changelog/{shownSlug}. Fixed once published.
              </p>
              <FieldError id={`${id}-slug-error`} error={fields?.slug} />
            </>
          )}
        </div>

        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">Tags</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-1">
            {POST_TAGS.map((t) => (
              <Label key={t} className="flex min-h-11 items-center gap-2.5 font-normal">
                <Checkbox
                  checked={tags.includes(t)}
                  onCheckedChange={(on) =>
                    setTags((now) => (on ? [...now, t] : now.filter((x) => x !== t)))
                  }
                />
                {TAG_LABELS[t]}
              </Label>
            ))}
          </div>
          {tags.map((t) => (
            <input key={t} type="hidden" name="tags" value={t} />
          ))}
          <FieldError id={`${id}-tags-error`} error={fields?.tags} />
        </fieldset>

        <ShippedIdeas ideas={ideas} linked={linked} error={fields?.ideaIds} notice={notice} />

        <div className="grid min-w-0 gap-2">
          <input type="hidden" name="body" value={body} />
          <Tabs
            className="min-w-0"
            defaultValue="write"
            onValueChange={(value) => {
              if (value === "preview") showPreview();
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label htmlFor={`${id}-body`}>Post</Label>
              <TabsList>
                <TabsTrigger value="write">Write</TabsTrigger>
                <TabsTrigger value="preview">Preview</TabsTrigger>
              </TabsList>
            </div>
            <TabsContent value="write" keepMounted className="grid gap-2 data-hidden:hidden">
              <Textarea
                id={`${id}-body`}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                maxLength={POST_BODY_MAX}
                rows={14}
                className="font-mono text-[0.8125rem]"
                placeholder={"## What changed\n\nYou can now switch to **dark mode** in Settings."}
                aria-invalid={fields?.body ? true : undefined}
                aria-describedby={`${id}-body-hint${fields?.body ? ` ${id}-body-error` : ""}`}
              />
              <p id={`${id}-body-hint`} className="text-xs text-muted-foreground">
                Markdown: ## heading, **bold**, _italic_, - list, [link](https://…), images as
                ![description](https://…). No HTML.
              </p>
              <FieldError id={`${id}-body-error`} error={fields?.body} />
            </TabsContent>
            <TabsContent
              value="preview"
              className="min-h-40 min-w-0 rounded-lg border border-border bg-background p-4"
              data-testid="post-preview"
            >
              {previewing ? (
                <p className="text-sm text-muted-foreground">Loading preview…</p>
              ) : preview === null ? (
                <p className="text-sm text-muted-foreground">
                  The preview couldn't load. Try again.
                </p>
              ) : preview === "" ? (
                <p className="text-sm text-muted-foreground">Nothing written yet.</p>
              ) : (
                <PostBody html={preview} />
              )}
            </TabsContent>
          </Tabs>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {published ? (
            <Button type="submit" name="intent" value="save" disabled={pending} aria-busy={pending}>
              {pending ? "Saving…" : "Save changes"}
            </Button>
          ) : (
            <>
              <Button
                type="submit"
                name="intent"
                value="publish"
                disabled={pending}
                aria-busy={pending}
              >
                Publish
              </Button>
              <Button
                type="submit"
                name="intent"
                value="save"
                variant="outline"
                disabled={pending}
                aria-busy={pending}
              >
                Save draft
              </Button>
            </>
          )}
          {pending ? (
            <p role="status" className="text-sm text-muted-foreground">
              Saving…
            </p>
          ) : state.status === "done" || (justSaved && state.status === "idle") ? (
            <p role="status" className="text-sm text-muted-foreground">
              {published ? "Saved. The changelog shows it within a minute." : "Saved."}
            </p>
          ) : null}
        </div>
      </form>

      {post ? (
        <div className="flex flex-wrap items-start gap-2 border-t border-divider pt-5">
          {published ? (
            <UnpublishButton projectId={projectId} projectSlug={projectSlug} postId={post.id} />
          ) : null}
          <DeleteButton projectId={projectId} projectSlug={projectSlug} postId={post.id} />
        </div>
      ) : null}
    </div>
  );
}

function UnpublishButton(ids: Ids) {
  const [state, action, pending] = useActionState(unpublishPostAction, initialState);
  return (
    <form action={action} className="contents">
      <Hidden {...ids} />
      <Button type="submit" size="sm" variant="outline" disabled={pending} aria-busy={pending}>
        {pending ? "Unpublishing…" : "Unpublish"}
      </Button>
      <Problem message={state.message} />
    </form>
  );
}

function DeleteButton(ids: Ids) {
  const [state, action, pending] = useActionState(deletePostAction, initialState);
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <Button type="button" size="sm" variant="ghost" onClick={() => setAsking(true)}>
        Delete…
      </Button>
    );
  }
  return (
    <form
      action={action}
      aria-label="Confirm the delete"
      className="flex basis-full flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/50 p-3"
    >
      <Hidden {...ids} />
      <p className="basis-full text-sm">Delete this post? This can’t be undone.</p>
      <Button type="submit" size="sm" variant="destructive" disabled={pending} aria-busy={pending}>
        {pending ? "Deleting…" : "Delete"}
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        disabled={pending}
        onClick={() => setAsking(false)}
      >
        Cancel
      </Button>
      <Problem message={state.message} />
    </form>
  );
}

function Problem({ message }: { message?: string | undefined }) {
  return message ? (
    <p role="alert" className="basis-full text-sm text-destructive">
      {message}
    </p>
  ) : null;
}

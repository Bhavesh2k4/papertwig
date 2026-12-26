"use client";

import {
  POST_SLUG_MAX,
  POST_TAGS,
  POST_TITLE_MAX,
  type PostTag,
  postSlug,
  TAG_LABELS,
} from "@papertwig/core/changelog";
import type { ShipIdea } from "@papertwig/db/changelog-dashboard";
import { Button } from "@papertwig/ui/components/button";
import { cn } from "@papertwig/ui/lib/utils";
import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useActionState, useId, useState } from "react";
import { FormError } from "../../../../form-error";
import { initialState } from "../../../../form-state";
import { savePostAction } from "./changelog-actions";
import { PostText } from "./changelog-body";
import { ShippedIdeas } from "./changelog-ideas";
import { DraftMark } from "./changelog-list";
import { PostMenu } from "./changelog-menu";
import { FieldError } from "./idea-forms";

// Writing a changelog post (Phase 10): its title and text on the page, its tags, ideas and
// address beside them. The address is suggested from the title until the post is first
// published, then fixed so links to it keep working.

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

export function PostEditor({
  projectId,
  projectSlug,
  base,
  changelogUrl,
  post,
  justSaved,
  linked,
  notice,
}: {
  projectId: string;
  projectSlug: string;
  /** The project's Feedback address. */
  base: string;
  changelogUrl: string;
  post: EditedPost | null;
  justSaved: boolean;
  linked: ShipIdea[];
  /** What publishing does with the ideas. */
  notice: ReactNode;
}) {
  const [state, action, pending] = useActionState(savePostAction, initialState);
  const [title, setTitle] = useState(post?.title ?? "");
  const [body, setBody] = useState(post?.bodyMd ?? "");
  const id = useId();
  const fields = state.status === "error" ? state.fields : undefined;
  const published = post?.status === "published";
  const saved = state.status === "done" || (justSaved && state.status === "idle");

  return (
    <form action={action} className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="projectSlug" value={projectSlug} />
      {post ? <input type="hidden" name="postId" value={post.id} /> : null}
      <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
        <Link
          href={`${base}?tab=changelog`}
          className="mr-auto inline-flex items-center gap-1.5 rounded-sm max-sm:w-full text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeftIcon aria-hidden className="size-4" />
          All posts
        </Link>
        <p role="status" className="text-[0.8125rem] text-muted-foreground">
          {saved && !pending ? (published ? "Saved. Live within a minute." : "Saved.") : null}
        </p>
        {post ? (
          <span data-testid="post-status" className="text-[0.8125rem] text-muted-foreground">
            {published ? "Published" : <DraftMark />}
          </span>
        ) : null}
        {post ? (
          <PostMenu
            projectId={projectId}
            projectSlug={projectSlug}
            postId={post.id}
            viewUrl={published ? `${changelogUrl}/${post.slug}` : null}
          />
        ) : null}
        {/* Save is first, so Enter in a field saves and never publishes. */}
        <Button
          type="submit"
          size="sm"
          name="intent"
          value="save"
          variant={published ? "default" : "outline"}
          disabled={pending}
          aria-busy={pending}
        >
          {pending ? "Saving…" : published ? "Save" : "Save draft"}
        </Button>
        {published ? null : (
          <Button type="submit" size="sm" name="intent" value="publish" disabled={pending}>
            Publish
          </Button>
        )}
      </div>
      <FormError message={state.message} />

      <div className="grid overflow-hidden rounded-sm border border-border bg-card lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0">
          <input
            name="title"
            aria-label="Title"
            required
            maxLength={POST_TITLE_MAX}
            autoComplete="off"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title"
            aria-invalid={fields?.title ? true : undefined}
            aria-describedby={fields?.title ? `${id}-title` : undefined}
            className="w-full bg-transparent px-6 pt-5 pb-3 text-2xl font-semibold tracking-[-0.02em] outline-none placeholder:text-subtle-foreground"
          />
          <Under id={`${id}-title`} error={fields?.title} />
          <PostText
            body={body}
            onChange={setBody}
            errorId={fields?.body ? `${id}-body` : undefined}
          />
          <Under id={`${id}-body`} error={fields?.body} />
        </div>
        <div className="divide-y divide-divider border-border bg-background max-lg:border-t lg:border-l">
          <Side name="Tags">
            <TagButtons saved={post?.tags ?? []} />
            <FieldError id={`${id}-tags`} error={fields?.tags} />
          </Side>
          <Side name="Ideas" note={notice}>
            <ShippedIdeas projectId={projectId} linked={linked} />
            <FieldError id={`${id}-ideas`} error={fields?.ideaIds} />
          </Side>
          <Side name="Address">
            {post?.dated ? (
              <p className="font-mono text-xs break-all text-muted-foreground">
                /changelog/<span className="text-foreground">{post.slug}</span>
              </p>
            ) : (
              <AddressField
                saved={post?.slug ?? ""}
                fromTitle={postSlug(title)}
                error={fields?.slug}
              />
            )}
          </Side>
        </div>
      </div>
    </form>
  );
}

/** A field's error, in line with the text it is under. */
function Under({ id, error }: { id: string; error: string | undefined }) {
  return error ? (
    <div className="px-6 pb-3">
      <FieldError id={id} error={error} />
    </div>
  ) : null;
}

function Side({ name, note, children }: { name: string; note?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid content-start gap-2.5 p-[18px]">
      <div className="grid gap-0.5">
        <h3 id={id} className="text-sm font-semibold">
          {name}
        </h3>
        {note}
      </div>
      {children}
    </section>
  );
}

function TagButtons({ saved }: { saved: PostTag[] }) {
  const [tags, setTags] = useState(saved);
  return (
    <div className="flex flex-wrap gap-1.5">
      {POST_TAGS.map((t) => {
        const on = tags.includes(t);
        return (
          <button
            key={t}
            type="button"
            aria-pressed={on}
            onClick={() => setTags(on ? tags.filter((x) => x !== t) : [...tags, t])}
            className={cn(
              "h-8 cursor-pointer rounded-sm border border-border bg-card px-3 text-[0.8125rem] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11",
              on && "border-foreground bg-foreground text-background hover:text-background",
            )}
          >
            {TAG_LABELS[t]}
          </button>
        );
      })}
      {tags.map((t) => (
        <input key={t} type="hidden" name="tags" value={t} />
      ))}
    </div>
  );
}

/** Until the first publish: the title's own address, or one typed here. */
function AddressField({
  saved,
  fromTitle,
  error,
}: {
  saved: string;
  fromTitle: string;
  error: string | undefined;
}) {
  const [slug, setSlug] = useState(saved);
  const id = useId();
  return (
    <>
      <div className="flex h-9 min-w-0 items-center rounded-sm border border-input bg-card font-mono text-xs focus-within:ring-2 focus-within:ring-ring pointer-coarse:h-11">
        <span className="shrink-0 pl-2.5 text-muted-foreground">/changelog/</span>
        <input
          name="slug"
          aria-label="Address"
          autoComplete="off"
          maxLength={POST_SLUG_MAX}
          value={slug}
          onChange={(e) => setSlug(e.target.value)}
          placeholder={fromTitle}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`}
          className="h-full min-w-0 flex-1 bg-transparent pr-2.5 outline-none placeholder:text-subtle-foreground"
        />
      </div>
      <p id={`${id}-hint`} className="text-[0.8125rem] text-muted-foreground">
        Fixed once published.
      </p>
      <FieldError id={`${id}-error`} error={error} />
    </>
  );
}

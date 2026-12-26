"use client";

import { hasLinkedInCard, postCard } from "@papertwig/core/post-card";
import {
  ADD_TESTIMONIAL_ERRORS,
  AVATAR_MAX_BYTES,
  AVATAR_TYPES,
} from "@papertwig/core/testimonial";
import {
  ADD_POST_ERRORS,
  type AddPostProblems,
  canTypeInstead,
  PLATFORM_NAMES,
  postLink,
  readPostError,
} from "@papertwig/core/testimonial-post";
import { Button } from "@papertwig/ui/components/button";
import { Input } from "@papertwig/ui/components/input";
import { PlatformMark } from "@papertwig/ui/platform-mark";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { FormError } from "../../../../form-error";
import { LinkedInCard } from "./linkedin-card";
import { NOT_SENT, Permission, send } from "./own-testimonials";
import { PostField, TypedPostFields } from "./post-fields";
import { FilledPost, useReadPost } from "./read-post";

// A social post as a testimonial (Phase 8 slice 6): its link first. A Bluesky or X post is
// then filled in from there (Phase 10); any other is typed in: the words as posted, the name,
// an optional handle and photo, and the date. Either way with the owner's permission tick.
// The route checks everything again.

const CHECK = "Please check the highlighted fields.";

export function AddPostForm({ projectId }: { projectId: string }) {
  const router = useRouter();
  const id = useId();
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<string | undefined>();
  const [problems, setProblems] = useState<AddPostProblems>({});
  const [added, setAdded] = useState(false);
  const [link, setLink] = useState("");
  const found = postLink(link);
  const { post, again } = useReadPost(link);
  const filled = post !== null && post !== "reading" && post.ok ? post.post : null;
  const unread = post !== null && post !== "reading" && !post.ok ? post.problem : null;
  const typed = found !== null && (post === null || (unread !== null && canTypeInstead(unread)));
  const ready = filled !== null || typed;

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (sending || post === "reading") return;
    const form = new FormData(e.currentTarget);
    const local = localProblems(form, found !== null, ready);
    setAdded(false);
    if (Object.keys(local).length > 0 || !ready) {
      setProblems(local);
      setMessage(Object.keys(local).length > 0 ? CHECK : undefined);
      return;
    }
    form.set("submitKey", key);
    if (filled) form.set("filled", "yes");
    setSending(true);
    setMessage(undefined);
    const body = await send(`/api/projects/${projectId}/testimonials/post`, form);
    setSending(false);
    if (body?.ok === true) {
      setProblems({});
      setAdded(true);
      setLink("");
      setKey(crypto.randomUUID());
      router.refresh();
      return;
    }
    setMessage(typeof body?.message === "string" ? body.message : NOT_SENT);
    setProblems(isProblems(body?.problems) ? body.problems : {});
  };

  return (
    <form key={key} onSubmit={submit} noValidate className="grid gap-4" aria-label="Add a post">
      <FormError message={message} />
      <PostField
        id={id}
        name="link"
        label="Link to the post"
        problem={problems.link}
        hint={
          found ? (
            <span className="inline-flex flex-wrap items-center gap-x-1.5 text-foreground">
              <PlatformMark platform={found.platform} />
              {post === "reading"
                ? "Reading the post…"
                : `A post on ${PLATFORM_NAMES[found.platform]}.${postCard(found, false) ? ` Your walls show the post as it looks there.` : ""}`}
            </span>
          ) : (
            "From X, LinkedIn, Reddit, Bluesky, Threads or Product Hunt. Posts on X and Bluesky are filled in for you."
          )
        }
      >
        {(field) => (
          <Input
            {...field}
            type="url"
            inputMode="url"
            required
            autoComplete="off"
            placeholder="https://"
            value={link}
            onChange={(e) => {
              setLink(e.currentTarget.value);
              setProblems({});
              setMessage(undefined);
              setAdded(false);
            }}
          />
        )}
      </PostField>
      {found && unread ? (
        <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
          <p>
            {readPostError(unread, found.platform)}
            {typed ? " You can type it in below, without the Verified mark." : null}
          </p>
          {unread === "unavailable" ? (
            <Button type="button" size="sm" variant="outline" onClick={again}>
              Try again
            </Button>
          ) : null}
        </div>
      ) : null}
      {filled ? <FilledPost post={filled} /> : null}
      {typed ? <TypedPostFields id={id} problems={problems} /> : null}
      {typed && found && hasLinkedInCard(found.url) ? (
        <LinkedInCard key={found.url} link={found} />
      ) : null}
      {ready ? (
        <Permission
          id={id}
          error={problems.permission}
          text="I have permission to show this post, with their name and photo."
        />
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={sending} aria-busy={sending}>
          {sending ? "Adding…" : "Add post"}
        </Button>
        {added && !sending ? (
          <p role="status" className="text-sm text-muted-foreground">
            Added. It waits for your approval with the others.
          </p>
        ) : null}
      </div>
    </form>
  );
}

/** What can be seen to be wrong before sending: the link, the tick and the photo. */
function localProblems(form: FormData, linkOk: boolean, ready: boolean): AddPostProblems {
  const out: AddPostProblems = {};
  if (!linkOk) out.link = ADD_POST_ERRORS.link;
  if (ready && form.get("permission") !== "yes") out.permission = ADD_POST_ERRORS.permission;
  const file = form.get("avatar");
  if (file instanceof File && file.size > 0) {
    if (file.size > AVATAR_MAX_BYTES) out.avatar = ADD_TESTIMONIAL_ERRORS.avatarSize;
    else if (!(AVATAR_TYPES as readonly string[]).includes(file.type)) {
      out.avatar = ADD_TESTIMONIAL_ERRORS.avatarType;
    }
  }
  return out;
}

function isProblems(value: unknown): value is AddPostProblems {
  return (
    typeof value === "object" &&
    value !== null &&
    Object.values(value).every((v) => typeof v === "string")
  );
}

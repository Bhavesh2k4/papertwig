"use client";

import {
  ADD_TESTIMONIAL_ERRORS,
  AVATAR_MAX_BYTES,
  AVATAR_TYPES,
  TESTIMONIAL_NAME_MAX,
  TESTIMONIAL_TEXT_MAX,
} from "@papertwig/core/testimonial";
import {
  ADD_POST_ERRORS,
  type AddPostProblems,
  HANDLE_MAX,
  PLATFORM_NAMES,
  postLink,
} from "@papertwig/core/testimonial-post";
import { Button } from "@papertwig/ui/components/button";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { Textarea } from "@papertwig/ui/components/textarea";
import { PlatformMark } from "@papertwig/ui/platform-mark";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { FormError } from "../../../../form-error";
import { NOT_SENT, Permission, send } from "./own-testimonials";

// A social post added by hand (Phase 8 slice 6): its link, the words as posted, the
// author's name and optional handle, the date and an optional photo, with the owner's
// permission tick. The route checks everything again; the link is never requested.

const CHECK = "Please check the highlighted fields.";
const optional = <span className="font-normal text-muted-foreground">(optional)</span>;
/** The owner's own today (en-CA writes YYYY-MM-DD); the server allows a day ahead. */
const today = () => new Date().toLocaleDateString("en-CA");

export function AddPostForm({ projectId }: { projectId: string }) {
  const router = useRouter();
  const id = useId();
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<string | undefined>();
  const [problems, setProblems] = useState<AddPostProblems>({});
  const [added, setAdded] = useState(false);
  const [link, setLink] = useState("");
  const found = link.trim() === "" ? null : postLink(link);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (sending) return;
    const form = new FormData(e.currentTarget);
    const local: AddPostProblems = {};
    if (!postLink(String(form.get("link") ?? ""))) local.link = ADD_POST_ERRORS.link;
    if (form.get("permission") !== "yes") local.permission = ADD_POST_ERRORS.permission;
    const file = form.get("avatar");
    if (file instanceof File && file.size > 0) {
      if (file.size > AVATAR_MAX_BYTES) local.avatar = ADD_TESTIMONIAL_ERRORS.avatarSize;
      else if (!(AVATAR_TYPES as readonly string[]).includes(file.type)) {
        local.avatar = ADD_TESTIMONIAL_ERRORS.avatarType;
      }
    }
    setAdded(false);
    if (Object.keys(local).length > 0) {
      setProblems(local);
      setMessage(CHECK);
      return;
    }
    form.set("submitKey", key);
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

  const fieldId = (f: keyof AddPostProblems) => `${id}-${f}`;
  const invalid = (f: keyof AddPostProblems, hint?: boolean) =>
    problems[f]
      ? { "aria-invalid": true, "aria-describedby": `${fieldId(f)}-error` }
      : hint
        ? { "aria-describedby": `${fieldId(f)}-hint` }
        : {};
  const error = (f: keyof AddPostProblems) =>
    problems[f] ? (
      <p id={`${fieldId(f)}-error`} className="text-sm text-destructive">
        {problems[f]}
      </p>
    ) : null;

  return (
    <form key={key} onSubmit={submit} noValidate className="grid gap-4" aria-label="Add a post">
      <FormError message={message} />
      <div className="grid gap-2">
        <Label htmlFor={fieldId("link")}>Link to the post</Label>
        <Input
          id={fieldId("link")}
          name="link"
          type="url"
          inputMode="url"
          required
          autoComplete="off"
          placeholder="https://"
          value={link}
          onChange={(e) => setLink(e.currentTarget.value)}
          {...invalid("link", true)}
        />
        <p
          id={`${fieldId("link")}-hint`}
          className="text-xs text-muted-foreground"
          aria-live="polite"
        >
          {found ? (
            <span className="inline-flex items-center gap-1.5 text-foreground">
              <PlatformMark platform={found.platform} />A post on {PLATFORM_NAMES[found.platform]}
            </span>
          ) : (
            "From X, LinkedIn, Reddit, Bluesky, Threads or Product Hunt. It is only linked, never opened by us."
          )}
        </p>
        {error("link")}
      </div>
      <div className="grid gap-2">
        <Label htmlFor={fieldId("text")}>Their words, as posted</Label>
        <Textarea
          id={fieldId("text")}
          name="text"
          required
          rows={4}
          maxLength={TESTIMONIAL_TEXT_MAX}
          {...invalid("text")}
        />
        {error("text")}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid content-start gap-2">
          <Label htmlFor={fieldId("name")}>Their name</Label>
          <Input
            id={fieldId("name")}
            name="name"
            required
            maxLength={TESTIMONIAL_NAME_MAX}
            autoComplete="off"
            {...invalid("name")}
          />
          {error("name")}
        </div>
        <div className="grid content-start gap-2">
          <Label htmlFor={fieldId("handle")}>Their handle {optional}</Label>
          <Input
            id={fieldId("handle")}
            name="handle"
            maxLength={HANDLE_MAX}
            autoComplete="off"
            placeholder="@name"
            {...invalid("handle")}
          />
          {error("handle")}
        </div>
        <div className="grid content-start gap-2">
          <Label htmlFor={fieldId("postedOn")}>Date posted</Label>
          <Input
            id={fieldId("postedOn")}
            name="postedOn"
            type="date"
            required
            max={today()}
            {...invalid("postedOn")}
          />
          {error("postedOn")}
        </div>
        <div className="grid content-start gap-2">
          <Label htmlFor={fieldId("avatar")}>Their photo {optional}</Label>
          <Input
            id={fieldId("avatar")}
            name="avatar"
            type="file"
            accept={AVATAR_TYPES.join(",")}
            className="h-auto py-2"
            {...invalid("avatar", true)}
          />
          <p id={`${fieldId("avatar")}-hint`} className="text-xs text-muted-foreground">
            Upload it yourself: nothing is taken from the post. Without one, their initials show.
          </p>
          {error("avatar")}
        </div>
      </div>
      <Permission
        id={id}
        error={problems.permission}
        text="I have permission to show this post, with their name and photo."
      />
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

function isProblems(value: unknown): value is AddPostProblems {
  return (
    typeof value === "object" &&
    value !== null &&
    Object.values(value).every((v) => typeof v === "string")
  );
}

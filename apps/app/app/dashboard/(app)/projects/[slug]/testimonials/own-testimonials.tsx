"use client";

import {
  ADD_TESTIMONIAL_ERRORS,
  type AddTestimonialProblems,
  AVATAR_MAX_BYTES,
  AVATAR_TYPES,
  TESTIMONIAL_NAME_MAX,
  TESTIMONIAL_ROLE_MAX,
  TESTIMONIAL_TEXT_MAX,
} from "@papertwig/core/testimonial";
import { Button } from "@papertwig/ui/components/button";
import { Checkbox } from "@papertwig/ui/components/checkbox";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { Textarea } from "@papertwig/ui/components/textarea";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { FormError } from "../../../../form-error";
import { NativeSelect } from "../../../forms/native-select";

// Testimonials the owner already has (Phase 8 slice 2): one added by hand here, or a CSV
// file (import-testimonials.tsx). Both post multipart form data to the app's routes (lib/testimonial-add.ts), which check
// everything again; the checks here only save a wasted upload. Each needs the owner's tick
// that they have permission to publish. A key made per add or import stores a retry once;
// a new one is made after each success.

export const NOT_SENT = "That could not be sent. Check your connection and try again.";
const CHECK = "Please check the highlighted fields.";

type Reply = { ok?: unknown; message?: unknown; problems?: unknown; stored?: unknown };

export async function send(url: string, body: FormData): Promise<Reply | null> {
  try {
    const res = await fetch(url, { method: "POST", body });
    return (await res.json().catch(() => null)) as Reply | null;
  } catch {
    return null;
  }
}

export function Permission({
  text,
  error,
  id,
}: {
  text: string;
  error?: string | undefined;
  id: string;
}) {
  return (
    <div className="grid gap-2">
      <Label className="flex items-start gap-3 font-normal">
        <Checkbox
          name="permission"
          value="yes"
          className="mt-0.5"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-permission-error` : undefined}
        />
        <span>{text}</span>
      </Label>
      {error ? (
        <p id={`${id}-permission-error`} className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

const optional = <span className="font-normal text-muted-foreground">(optional)</span>;

/** One testimonial by hand: their words, name, rating, optional role and photo. */
export function AddTestimonialForm({ projectId }: { projectId: string }) {
  const router = useRouter();
  const id = useId();
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<string | undefined>();
  const [problems, setProblems] = useState<AddTestimonialProblems>({});
  const [added, setAdded] = useState(false);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (sending) return;
    const form = new FormData(e.currentTarget);
    const local: AddTestimonialProblems = {};
    if (form.get("permission") !== "yes") local.permission = ADD_TESTIMONIAL_ERRORS.permission;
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
    const body = await send(`/api/projects/${projectId}/testimonials`, form);
    setSending(false);
    if (body?.ok === true) {
      setProblems({});
      setAdded(true);
      setKey(crypto.randomUUID());
      router.refresh();
      return;
    }
    setMessage(typeof body?.message === "string" ? body.message : NOT_SENT);
    setProblems(isProblems(body?.problems) ? body.problems : {});
  };

  const fieldId = (f: keyof AddTestimonialProblems) => `${id}-${f}`;
  const invalid = (f: keyof AddTestimonialProblems) =>
    problems[f] ? { "aria-invalid": true, "aria-describedby": `${fieldId(f)}-error` } : {};
  const error = (f: keyof AddTestimonialProblems) =>
    problems[f] ? (
      <p id={`${fieldId(f)}-error`} className="text-sm text-destructive">
        {problems[f]}
      </p>
    ) : null;

  return (
    // Keyed by the add's key, so a success clears every field (Base UI's checkbox keeps its
    // own state through a form reset): permission is ticked again for the next one.
    <form
      key={key}
      onSubmit={submit}
      noValidate
      className="grid gap-4"
      aria-label="Add a testimonial"
    >
      <FormError message={message} />
      <div className="grid gap-2">
        <Label htmlFor={fieldId("text")}>Their words</Label>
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
          <Label htmlFor={fieldId("role")}>Role or company {optional}</Label>
          <Input
            id={fieldId("role")}
            name="role"
            maxLength={TESTIMONIAL_ROLE_MAX}
            autoComplete="off"
            {...invalid("role")}
          />
          {error("role")}
        </div>
        <div className="grid content-start gap-2">
          <Label htmlFor={fieldId("rating")}>Rating</Label>
          <NativeSelect
            id={fieldId("rating")}
            name="rating"
            required
            defaultValue=""
            {...invalid("rating")}
          >
            <option value="" disabled>
              Choose…
            </option>
            {[5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={n}>
                {n} of 5 stars
              </option>
            ))}
          </NativeSelect>
          {error("rating")}
        </div>
        <div className="grid content-start gap-2">
          <Label htmlFor={fieldId("avatar")}>Their photo {optional}</Label>
          <Input
            id={fieldId("avatar")}
            name="avatar"
            type="file"
            accept={AVATAR_TYPES.join(",")}
            className="h-auto py-2"
            aria-invalid={problems.avatar ? true : undefined}
            aria-describedby={
              problems.avatar ? `${fieldId("avatar")}-error` : `${fieldId("avatar")}-hint`
            }
          />
          <p id={`${fieldId("avatar")}-hint`} className="text-xs text-muted-foreground">
            PNG, JPEG or WebP, up to 1 MB. Its location and camera details are removed.
          </p>
          {error("avatar")}
        </div>
        <div className="grid content-start gap-2 sm:col-span-2">
          <Label htmlFor={fieldId("video")}>Video link {optional}</Label>
          <Input
            id={fieldId("video")}
            name="video"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            placeholder="https://www.loom.com/share/…"
            aria-invalid={problems.video ? true : undefined}
            aria-describedby={
              problems.video ? `${fieldId("video")}-error` : `${fieldId("video")}-hint`
            }
          />
          <p id={`${fieldId("video")}-hint`} className="text-xs text-muted-foreground">
            A YouTube or Loom link to their video.
          </p>
          {error("video")}
        </div>
      </div>
      <Permission
        id={id}
        error={problems.permission}
        text="I have their permission to publish this testimonial with their name, role, photo and video."
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={sending} aria-busy={sending}>
          {sending ? "Adding…" : "Add testimonial"}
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

function isProblems(value: unknown): value is AddTestimonialProblems {
  return (
    typeof value === "object" &&
    value !== null &&
    Object.values(value).every((v) => typeof v === "string")
  );
}

"use client";

import {
  AVATAR_TYPES,
  TESTIMONIAL_NAME_MAX,
  TESTIMONIAL_TEXT_MAX,
} from "@papertwig/core/testimonial";
import { type AddPostProblems, HANDLE_MAX } from "@papertwig/core/testimonial-post";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { Textarea } from "@papertwig/ui/components/textarea";
import type { ReactNode } from "react";

const optional = <span className="font-normal text-muted-foreground">(optional)</span>;
/** The owner's own today (en-CA writes YYYY-MM-DD); the server allows a day ahead. */
const today = () => new Date().toLocaleDateString("en-CA");

type Name = keyof AddPostProblems;

/** A label, its input and what is wrong with it; `hint` shows under the input. */
export function PostField({
  id,
  name,
  label,
  problem,
  hint,
  children,
}: {
  id: string;
  name: Name;
  label: ReactNode;
  problem: string | undefined;
  hint?: ReactNode;
  children: (props: {
    id: string;
    name: Name;
    "aria-invalid"?: true;
    "aria-describedby"?: string;
  }) => ReactNode;
}) {
  const field = `${id}-${name}`;
  const described = problem ? `${field}-error` : hint ? `${field}-hint` : undefined;
  return (
    <div className="grid content-start gap-2">
      <Label htmlFor={field}>{label}</Label>
      {children({
        id: field,
        name,
        ...(problem ? { "aria-invalid": true } : {}),
        ...(described ? { "aria-describedby": described } : {}),
      })}
      {hint ? (
        <p id={`${field}-hint`} className="text-xs text-muted-foreground" aria-live="polite">
          {hint}
        </p>
      ) : null}
      {problem ? (
        <p id={`${field}-error`} className="text-sm text-destructive">
          {problem}
        </p>
      ) : null}
    </div>
  );
}

/** The post typed in by the owner, for a platform we can't read. */
export function TypedPostFields({ id, problems }: { id: string; problems: AddPostProblems }) {
  return (
    <>
      <PostField id={id} name="text" label="Their words, as posted" problem={problems.text}>
        {(field) => <Textarea {...field} required rows={4} maxLength={TESTIMONIAL_TEXT_MAX} />}
      </PostField>
      <div className="grid gap-4 sm:grid-cols-2">
        <PostField id={id} name="name" label="Their name" problem={problems.name}>
          {(field) => (
            <Input {...field} required maxLength={TESTIMONIAL_NAME_MAX} autoComplete="off" />
          )}
        </PostField>
        <PostField
          id={id}
          name="handle"
          label={<>Their handle {optional}</>}
          problem={problems.handle}
        >
          {(field) => (
            <Input {...field} maxLength={HANDLE_MAX} autoComplete="off" placeholder="@name" />
          )}
        </PostField>
        <PostField id={id} name="postedOn" label="Date posted" problem={problems.postedOn}>
          {(field) => <Input {...field} type="date" required max={today()} />}
        </PostField>
        <PostField
          id={id}
          name="avatar"
          label={<>Their photo {optional}</>}
          problem={problems.avatar}
          hint="Without one, their initials show."
        >
          {(field) => (
            <Input {...field} type="file" accept={AVATAR_TYPES.join(",")} className="h-auto py-2" />
          )}
        </PostField>
      </div>
    </>
  );
}

"use client";

import type { FormTheme } from "@papertwig/core/form-theme";
import type { CollectAsk, CollectPage } from "@papertwig/core/testimonial-collect";
import { Button } from "@papertwig/ui/components/button";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { Textarea } from "@papertwig/ui/components/textarea";
import { cn } from "@papertwig/ui/lib/utils";
import { ImageIcon, StarIcon } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import {
  buttonLook,
  heading,
  LogoPicture,
  lineArea,
  linePart,
  MadeWith,
  stageLook,
} from "./form/stage";
import { themeStyleOf } from "./form/theme-style";

// The page where customers leave a testimonial, drawn once: the pages Worker's own
// (/testimonial) and its preview in the dashboard. It wears the same themes as a form.

/** The page itself, in its theme: the logo, one column of `children`, the badge. */
export function CollectPaper({
  look,
  logo,
  badge,
  middle,
  className,
  children,
}: {
  look: FormTheme;
  logo: string | null;
  badge: ReactNode;
  /** The thank-you page's words sit in the middle. */
  middle?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      style={themeStyleOf(look)}
      {...stageLook(look)}
      className={cn(
        "customer-look flex flex-col bg-card text-foreground antialiased",
        "text-[calc(1rem*var(--text-scale,1))]",
        className,
      )}
    >
      <div
        className={cn(
          "mx-auto grid w-full max-w-[560px] flex-1 gap-8 px-5 py-10 sm:px-6 sm:py-14 centred:justify-items-center centred:text-center",
          middle ? "content-center" : "content-start",
        )}
      >
        {logo ? <LogoPicture src={logo} theme={look} /> : null}
        {children}
      </div>
      {badge}
    </div>
  );
}

/** The badge in the corner, as on a form. */
export function CollectBadge({ href }: { href?: string }) {
  return (
    <div className="px-4 pb-4 sm:px-6 sm:pb-5">
      <MadeWith {...(href ? { href } : {})} />
    </div>
  );
}

export function CollectWords({ title, text }: { title: string; text: string }) {
  return (
    <div className="grid gap-2">
      <h1
        className={cn(
          heading,
          "text-[calc(1.75rem*var(--text-scale,1))] leading-tight font-medium tracking-[-0.015em] text-balance wrap-anywhere",
        )}
      >
        {title}
      </h1>
      {text ? (
        <p className="whitespace-pre-line text-muted-foreground wrap-anywhere">{text}</p>
      ) : null}
    </div>
  );
}

export type CollectLimits = { text: number; name: number; role: number; photo: string };
type Problems = Partial<Record<string, string>>;

const line = cn(linePart, "centred:text-center");
const optional = <span className="font-normal text-muted-foreground">(optional)</span>;

/** The questions. Stars, words, a name and the consent box always; the rest as `asks` says. */
export function CollectFields({
  id,
  asks,
  consent,
  limits,
  problems = {},
  email,
}: {
  /** Starts every field's id. */
  id: string;
  asks: CollectPage["asks"];
  consent: string;
  limits: CollectLimits;
  problems?: Problems;
  /** The email they paid with (collect-email.tsx), where it is asked. */
  email?: ReactNode;
}) {
  const props = (name: string, hint?: boolean) => {
    const bad = problems[name] !== undefined;
    const by = bad ? `${id}-${name}-error` : hint ? `${id}-${name}-hint` : undefined;
    return {
      id: `${id}-${name}`,
      name,
      ...(bad ? { "aria-invalid": true } : {}),
      ...(by ? { "aria-describedby": by } : {}),
    };
  };
  const error = (name: string) =>
    problems[name] ? (
      <p id={`${id}-${name}-error`} className="text-sm font-medium text-destructive">
        {problems[name]}
      </p>
    ) : null;
  const label = (name: string, text: string, ask?: CollectAsk) => (
    <Label htmlFor={`${id}-${name}`} className="text-question centred:justify-center">
      {text} {ask ? optional : null}
    </Label>
  );
  return (
    <>
      <Stars problem={error("rating")} invalid={problems.rating !== undefined} id={id} />
      <div className="grid gap-2">
        {label("text", "Your testimonial")}
        <Textarea
          {...props("text")}
          required
          rows={2}
          maxLength={limits.text}
          placeholder="What did you like?"
          className={cn(lineArea, line, "min-h-20")}
        />
        {error("text")}
      </div>
      <div className="grid gap-2">
        {label("name", "Your name")}
        <Input
          {...props("name")}
          required
          maxLength={limits.name}
          autoComplete="name"
          className={line}
        />
        {error("name")}
      </div>
      {asks.role ? (
        <div className="grid gap-2">
          {label("role", "Role or company", "role")}
          <Input
            {...props("role")}
            maxLength={limits.role}
            autoComplete="organization-title"
            className={line}
          />
          {error("role")}
        </div>
      ) : null}
      {asks.photo ? (
        <div className="grid gap-2">
          {label("avatar", "Your photo", "photo")}
          <Photo id={id} accept={limits.photo} input={props("avatar", true)} />
          {error("avatar")}
        </div>
      ) : null}
      {asks.video ? (
        <div className="grid gap-2">
          {label("video", "Video link", "video")}
          <Input
            {...props("video", true)}
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            placeholder="https://youtu.be/…"
            className={line}
          />
          <p id={`${id}-video-hint`} className="text-xs text-muted-foreground">
            A YouTube or Loom link to a video of you. It plays only when someone presses play.
          </p>
          {error("video")}
        </div>
      ) : null}
      {email}
      <div className="grid gap-2">
        <label className="flex items-start gap-3 text-left text-sm">
          <input
            type="checkbox"
            {...props("consent")}
            value="yes"
            required
            className="mt-0.5 size-5 shrink-0 accent-primary focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
          />
          <span>{consent}</span>
        </label>
        {error("consent")}
      </div>
    </>
  );
}

function Stars({ id, invalid, problem }: { id: string; invalid: boolean; problem: ReactNode }) {
  const [rating, setRating] = useState(0);
  return (
    <fieldset className="grid gap-1">
      <legend className="mb-1 text-sm font-medium text-question centred:w-full">Your rating</legend>
      <div className="-ml-2 flex text-button-ink centred:ml-0 centred:justify-center">
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className="relative">
            <input
              type="radio"
              name="rating"
              value={n}
              checked={rating === n}
              onChange={() => setRating(n)}
              aria-label={`${n} of 5 stars`}
              className="peer absolute inset-0 size-full cursor-pointer opacity-0"
              {...(invalid
                ? { "aria-invalid": true, "aria-describedby": `${id}-rating-error` }
                : {})}
            />
            <span
              aria-hidden
              className="grid size-11 place-items-center rounded-lg peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-aria-invalid:text-destructive"
            >
              <StarIcon className={cn("size-7", n <= rating && "fill-current")} strokeWidth={1.5} />
            </span>
          </label>
        ))}
      </div>
      {problem}
    </fieldset>
  );
}

/** A photo to choose, shown round once chosen. */
function Photo({
  id,
  accept,
  input,
}: {
  id: string;
  accept: string;
  input: React.ComponentProps<"input">;
}) {
  const [photo, setPhoto] = useState<{ name: string; url: string } | null>(null);
  useEffect(() => () => void (photo && URL.revokeObjectURL(photo.url)), [photo]);
  return (
    <>
      <label className="flex w-fit max-w-full cursor-pointer items-center gap-3 rounded-lg text-sm text-muted-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-4 has-focus-visible:ring-offset-card centred:justify-self-center">
        <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-full border border-dashed border-input">
          {photo ? (
            <img src={photo.url} alt="" className="size-full object-cover" />
          ) : (
            <ImageIcon aria-hidden className="size-4" />
          )}
        </span>
        <span className="min-w-0 truncate">{photo?.name ?? "Choose a photo"}</span>
        <input
          type="file"
          {...input}
          accept={accept}
          className="sr-only"
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            setPhoto(file ? { name: file.name, url: URL.createObjectURL(file) } : null);
          }}
        />
      </label>
      <p id={`${id}-avatar-hint`} className="text-xs text-muted-foreground">
        PNG, JPEG or WebP, up to 1 MB. Its location and camera details are removed.
      </p>
    </>
  );
}

export function CollectSend({
  look,
  ...props
}: { look: FormTheme } & Pick<
  React.ComponentProps<typeof Button>,
  "type" | "disabled" | "children"
>) {
  return (
    <Button
      size="lg"
      className={cn(
        "justify-self-start centred:justify-self-center",
        buttonLook(look),
        look.buttonWide && "w-full",
      )}
      {...props}
    />
  );
}

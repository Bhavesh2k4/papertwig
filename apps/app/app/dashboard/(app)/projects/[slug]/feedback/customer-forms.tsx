"use client";

import {
  EMAIL_MAX,
  IDEA_DETAILS_MAX,
  IDEA_TITLE_MAX,
  VOTER_NAME_MAX,
} from "@papertwig/core/feedback";
import { Button } from "@papertwig/ui/components/button";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { Textarea } from "@papertwig/ui/components/textarea";
import { useActionState, useId } from "react";
import { FormError } from "../../../../form-error";
import { type FormState, initialState } from "../../../../form-state";
import { NativeSelect } from "../../../forms/native-select";
import { addCustomerIdeaAction, addCustomerVoteAction } from "./idea-actions";
import { FieldError, Hidden, type Ids, Saved } from "./idea-forms";

// An idea or a vote the owner adds for a customer (Phase 7 slice 3): it counts at once and
// the customer gets no email.

/** A customer's email and optional name, for a vote or an idea. */
function CustomerFields({ state }: { state: FormState }) {
  const id = useId();
  const email = state.fields?.email;
  const name = state.fields?.name;
  const typed = state.status === "error" ? state.values : undefined;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="grid gap-2">
        <Label htmlFor={`${id}-email`}>Their email</Label>
        <Input
          id={`${id}-email`}
          name="email"
          type="email"
          required
          maxLength={EMAIL_MAX}
          autoComplete="off"
          defaultValue={typed?.email ?? ""}
          aria-invalid={email ? true : undefined}
          aria-describedby={email ? `${id}-email-error` : undefined}
        />
        <FieldError id={`${id}-email-error`} error={email} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-name`}>
          Their name <span className="font-normal text-muted-foreground">(optional)</span>
        </Label>
        <Input
          id={`${id}-name`}
          name="name"
          maxLength={VOTER_NAME_MAX}
          autoComplete="off"
          defaultValue={typed?.name ?? ""}
          aria-invalid={name ? true : undefined}
          aria-describedby={name ? `${id}-name-error` : undefined}
        />
        <FieldError id={`${id}-name-error`} error={name} />
      </div>
    </div>
  );
}

const NO_EMAIL = "It counts at once. We send them no email.";

/** A vote for a customer who asked by email, chat or a call. */
export function CustomerVoteForm({ projectId, ideaId }: Ids) {
  const [state, action, pending] = useActionState(addCustomerVoteAction, initialState);
  return (
    <form action={action} className="grid gap-3" aria-label="Add a vote for a customer">
      <FormError message={state.message} />
      <Hidden projectId={projectId} ideaId={ideaId} />
      <CustomerFields state={state} />
      <p className="text-xs text-muted-foreground">{NO_EMAIL}</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="outline" disabled={pending} aria-busy={pending}>
          {pending ? "Adding…" : "Add vote"}
        </Button>
        <Saved state={state} pending={pending} text="Vote added." />
      </div>
    </form>
  );
}

/** An idea for a customer: straight onto the board, with their vote. */
export function CustomerIdeaForm({
  projectId,
  categories,
}: {
  projectId: string;
  categories: { id: string; name: string }[];
}) {
  const [state, action, pending] = useActionState(addCustomerIdeaAction, initialState);
  const id = useId();
  const typed = state.status === "error" ? state.values : undefined;
  const title = state.fields?.title;
  const details = state.fields?.details;
  return (
    <form action={action} className="grid gap-4">
      <FormError message={state.message} />
      <Hidden projectId={projectId} />
      <div className="grid gap-2">
        <Label htmlFor={`${id}-title`}>Title</Label>
        <Input
          id={`${id}-title`}
          name="title"
          required
          maxLength={IDEA_TITLE_MAX}
          autoComplete="off"
          defaultValue={typed?.title ?? ""}
          aria-invalid={title ? true : undefined}
          aria-describedby={title ? `${id}-title-error` : undefined}
        />
        <FieldError id={`${id}-title-error`} error={title} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-details`}>
          Details <span className="font-normal text-muted-foreground">(optional)</span>
        </Label>
        <Textarea
          id={`${id}-details`}
          name="details"
          maxLength={IDEA_DETAILS_MAX}
          defaultValue={typed?.details ?? ""}
          aria-invalid={details ? true : undefined}
          aria-describedby={details ? `${id}-details-error` : undefined}
        />
        <FieldError id={`${id}-details-error`} error={details} />
      </div>
      {categories.length > 0 ? (
        <div className="grid gap-2">
          <Label htmlFor={`${id}-category`}>Category</Label>
          <NativeSelect
            id={`${id}-category`}
            name="categoryId"
            defaultValue={typed?.categoryId ?? ""}
          >
            <option value="">None</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
        </div>
      ) : null}
      <CustomerFields state={state} />
      <p className="text-xs text-muted-foreground">
        It goes straight onto the board with their vote. We send them no email.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {pending ? "Adding…" : "Add idea"}
        </Button>
        <Saved state={state} pending={pending} text="Added to the board." />
      </div>
    </form>
  );
}

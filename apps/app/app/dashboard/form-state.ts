// What a dashboard Server Action returns to its form. A "use server" file may export only
// async functions, so the type and the starting value live here.
type Fields = {
  name?: string | undefined;
  projectId?: string | undefined;
  slug?: string | undefined;
  confirm?: string | undefined;
  // Feedback's owner tools (Phase 7 slice 3).
  email?: string | undefined;
  title?: string | undefined;
  details?: string | undefined;
  reply?: string | undefined;
  // Changelog posts (Phase 7 slice 6).
  body?: string | undefined;
  tags?: string | undefined;
  // Their shipped ideas (slice 7).
  ideaIds?: string | undefined;
};

export type FormState = {
  status: "idle" | "error" | "done";
  /** An error about the whole form, such as a project that no longer exists. */
  message?: string;
  fields?: Fields | undefined;
  /** The waitlist the project already has, when a second one was refused. */
  waitlistId?: string;
  /** What the person typed, put back after an error (React resets the form). */
  values?: {
    name?: string;
    slug?: string;
    confirm?: string;
    projectId?: string;
    template?: string;
    email?: string;
    title?: string;
    details?: string;
    reply?: string;
    categoryId?: string;
  };
};

export const initialState: FormState = { status: "idle" };

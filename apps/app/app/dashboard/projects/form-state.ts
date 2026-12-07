// What a project Server Action returns to its form. A "use server" file may export only
// async functions, so the type and the starting value live here.
export type FormState = {
  status: "idle" | "error" | "done";
  /** An error about the whole form, such as a project that no longer exists. */
  message?: string;
  fields?: { name?: string | undefined; slug?: string | undefined } | undefined;
  /** What the person typed, put back after an error (React resets the form). */
  values?: { name?: string; slug?: string };
};

export const initialState: FormState = { status: "idle" };

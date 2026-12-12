// What a dashboard Server Action returns to its form. A "use server" file may export only
// async functions, so the type and the starting value live here.
type Fields = {
  name?: string | undefined;
  projectId?: string | undefined;
  slug?: string | undefined;
  confirm?: string | undefined;
};

export type FormState = {
  status: "idle" | "error" | "done";
  /** An error about the whole form, such as a project that no longer exists. */
  message?: string;
  fields?: Fields | undefined;
  /** What the person typed, put back after an error (React resets the form). */
  values?: {
    name?: string;
    slug?: string;
    confirm?: string;
    projectId?: string;
    template?: string;
  };
};

export const initialState: FormState = { status: "idle" };

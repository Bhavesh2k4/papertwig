// The picture on a form's page (Phase 10): the welcome page, a question or an ending has at most one. No Zod
// here: the renderer and the builder use it in the browser; form-questions.ts checks the shape.

import type { FormDefinition } from "./form.ts";

type Question = FormDefinition["questions"][number];
type Ending = NonNullable<FormDefinition["endings"]>[number];
type Welcome = NonNullable<FormDefinition["welcome"]>;
export type PagePicture = NonNullable<Question["picture"]>;

/** A page's picture. An ending from before pages had one shows its old cover above the words. */
export function pictureOf(page: Question | Ending | Welcome): PagePicture | undefined {
  if (page.picture) return page.picture;
  return "imageId" in page && page.imageId ? { imageId: page.imageId, layout: "stack" } : undefined;
}

/** Puts a picture on the welcome page, or the question or ending with this id, or takes it off. */
export function setPicture(
  def: FormDefinition,
  id: string,
  kind: "question" | "ending" | "welcome",
  picture: PagePicture | undefined,
): FormDefinition {
  if (kind === "welcome") {
    if (!def.welcome) return def;
    const { picture: _, ...rest } = def.welcome;
    return { ...def, welcome: picture ? { ...rest, picture } : rest };
  }
  if (kind === "question")
    return {
      ...def,
      questions: def.questions.map((q) => {
        if (q.id !== id) return q;
        const { picture: _, ...rest } = q;
        return (picture ? { ...rest, picture } : rest) as Question;
      }),
    };
  return {
    ...def,
    endings: def.endings?.map((e) => {
      if (e.id !== id) return e;
      const { picture: _, imageId: _old, ...rest } = e;
      return picture ? { ...rest, picture } : rest;
    }),
  };
}

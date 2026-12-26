import { describe, expect, it } from "vitest";
import { type FormDefinition, FormDraft } from "./form.ts";
import { changeType, duplicateQuestion } from "./form-edit.ts";
import { type PagePicture, pictureOf, setPicture } from "./form-picture.ts";

const IMG = "019b0000-0000-7000-8000-000000000001";
const OLD = "019b0000-0000-7000-8000-000000000002";
const picture: PagePicture = { imageId: IMG, layout: "split", side: "right", x: 20, y: 80 };
const def: FormDefinition = {
  layout: "steps",
  questions: [
    { id: "q1", type: "email", label: "Email", required: true },
    { id: "q2", type: "short_text", label: "Name", required: false },
  ],
  endings: [{ id: "q1", title: "Thanks", imageId: OLD }],
};
const saves = (p: unknown) =>
  FormDraft.safeParse({ ...def, questions: [{ ...def.questions[0], picture: p }] }).success;

describe("a page's picture", () => {
  it("goes on one question and comes off again", () => {
    const on = setPicture(def, "q1", "question", picture);
    expect(on.questions.map(pictureOf)).toEqual([picture, undefined]);
    // An ending may share a question's id; it is a page of its own.
    expect(on.endings).toEqual(def.endings);
    expect(setPicture(on, "q1", "question", undefined)).toEqual(def);
  });

  it("on an ending takes the place of its old cover, which shows until then", () => {
    const [ending] = def.endings ?? [];
    expect(ending && pictureOf(ending)).toEqual({ imageId: OLD, layout: "stack" });
    expect(setPicture(def, "q1", "ending", picture).endings).toEqual([
      { id: "q1", title: "Thanks", picture },
    ]);
    expect(setPicture(def, "q1", "ending", undefined).endings).toEqual([
      { id: "q1", title: "Thanks" },
    ]);
  });

  it("stays when the question's type changes or it is copied", () => {
    const on = setPicture(def, "q1", "question", picture);
    expect(changeType(on, "q1", "rating").questions[0]?.picture).toEqual(picture);
    expect(duplicateQuestion(on, "q1").def.questions[1]?.picture).toEqual(picture);
  });

  it("is saved only in its shape", () => {
    expect(saves(picture)).toBe(true);
    expect(saves({ imageId: IMG, layout: "cover" })).toBe(true);
    for (const bad of [
      { imageId: "../etc/passwd", layout: "cover" },
      { imageId: IMG, layout: "poster" },
      { imageId: IMG, layout: "split", side: "top" },
      { imageId: IMG, layout: "cover", x: 101 },
      { imageId: IMG, layout: "cover", y: -1 },
      { imageId: IMG, layout: "cover", url: "https://example.com/a.png" },
    ])
      expect(saves(bad), JSON.stringify(bad)).toBe(false);
  });
});

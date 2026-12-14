import { describe, expect, it } from "vitest";
import { EMAIL_PROBLEMS, emailProblem, suggestEmail } from "./email-hint.ts";
import { SignInInput } from "./sign-in.ts";

describe("emailProblem", () => {
  it.each([
    ["", "empty"],
    ["   ", "empty"],
    ["maya", "at"],
    ["maya.acme.co", "at"],
    ["maya@", "incomplete"],
    ["maya@acme", "incomplete"],
    ["maya@acme.c", "incomplete"],
    ["@acme.co", "incomplete"],
    ["ma ya@acme.co", "incomplete"],
    ["maya@acme.co.", "incomplete"],
    [`${"a".repeat(250)}@x.co`, "long"],
  ])("%j is %s", (value, problem) => {
    expect(emailProblem(value)).toBe(problem);
  });

  it.each(["maya@acme.co", " maya@acme.co ", "a.b+c@mail.example.org"])("%j is fine", (value) => {
    expect(emailProblem(value)).toBeNull();
  });

  it("passes nothing the server would refuse for its shape", () => {
    for (const value of ["maya@acme.co", "a.b+c@mail.example.org", "x@y.io"]) {
      expect(emailProblem(value)).toBeNull();
      expect(SignInInput.safeParse({ email: value }).success).toBe(true);
    }
  });

  it("has a message for every problem", () => {
    for (const message of Object.values(EMAIL_PROBLEMS)) expect(message).not.toBe("");
  });
});

describe("suggestEmail", () => {
  it.each([
    ["maya@gmial.com", "maya@gmail.com"],
    ["Maya.Lee@GMAIL.CON", "Maya.Lee@gmail.com"],
    [" maya@hotmial.com ", "maya@hotmail.com"],
    ["maya@outlok.com", "maya@outlook.com"],
    ["maya@yahooo.com", "maya@yahoo.com"],
  ])("%j becomes %j", (value, fixed) => {
    expect(suggestEmail(value)).toBe(fixed);
  });

  it.each(["maya@gmail.com", "maya@acme.co", "maya@gmial.company", "maya", "@gmial.com", ""])(
    "%j has no suggestion",
    (value) => {
      expect(suggestEmail(value)).toBeNull();
    },
  );
});

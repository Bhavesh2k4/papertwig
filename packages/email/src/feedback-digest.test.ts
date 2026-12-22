import { describe, expect, it } from "vitest";
import { feedbackDigestEmail } from "./feedback-digest.ts";

const site = "https://acme.papertwig.link";
const base = {
  projectName: "Acme",
  changelogUrl: `${site}/changelog`,
  boardUrl: `${site}/feedback`,
  unsubscribeUrl: `${site}/feedback/unsubscribe?v=1&t=x`,
  postsNamed: 5,
  ideasNamed: 10,
};
const post = (n: number) => ({ title: `Post ${n}`, url: `${site}/changelog/post-${n}` });
const idea = (n: number) => ({
  title: `Idea ${n}`,
  status: "Planned",
  url: `${site}/feedback/${n}`,
});

describe("feedbackDigestEmail", () => {
  it("lists the week's posts and the ideas that moved, each linked", () => {
    const email = feedbackDigestEmail({
      ...base,
      posts: [post(1)],
      ideas: [{ ...idea(1), status: "In progress" }],
    });
    expect(email.subject).toBe("Acme: this week's updates");
    expect(email.text).toContain(`New posts:\n- Post 1: ${site}/changelog/post-1`);
    expect(email.text).toContain(
      `Ideas you follow:\n- “Idea 1” is In progress: ${site}/feedback/1`,
    );
    expect(email.text).toContain(`Unsubscribe from Acme's updates: ${base.unsubscribeUrl}`);
    expect(email.html).toContain(`<a href="${site}/changelog/post-1">Post 1</a>`);
    expect(email.html).toContain(`<a href="${site}/feedback/1">Idea 1</a> is In progress`);
    expect(email.html).toContain(
      'href="https://acme.papertwig.link/feedback/unsubscribe?v=1&amp;t=x"',
    );
  });

  it("leaves out an empty section", () => {
    const onlyPosts = feedbackDigestEmail({ ...base, posts: [post(1)], ideas: [] });
    expect(onlyPosts.text).not.toContain("Ideas you follow");
    expect(onlyPosts.html).not.toContain("Ideas you follow");
    const onlyIdeas = feedbackDigestEmail({ ...base, posts: [], ideas: [idea(1)] });
    expect(onlyIdeas.text).not.toContain("New posts");
  });

  it("names a few, then links the rest", () => {
    const email = feedbackDigestEmail({
      ...base,
      posts: [1, 2, 3, 4, 5, 6, 7].map(post),
      ideas: Array.from({ length: 12 }, (_, i) => idea(i + 1)),
    });
    expect(email.text).toContain("Post 5");
    expect(email.text).not.toContain("Post 6");
    expect(email.text).toContain(`- and 2 more: ${site}/changelog`);
    expect(email.text).toContain(`- and 2 more: ${site}/feedback\n`);
  });

  it("escapes the owner's text and keeps it to one line", () => {
    const email = feedbackDigestEmail({
      ...base,
      projectName: "A<b>cme\nBcc: x",
      posts: [{ title: "<script>x</script>", url: `${site}/changelog/x` }],
      ideas: [],
    });
    expect(email.subject).not.toContain("\n");
    expect(email.html).not.toContain("<script>");
    expect(email.html).not.toContain("<b>cme");
  });
});

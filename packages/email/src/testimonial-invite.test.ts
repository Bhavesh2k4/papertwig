import { describe, expect, it } from "vitest";
import { testimonialInviteEmail } from "./testimonial-invite.ts";

const input = {
  project: "Acme <Inc>",
  message: "Hi,\nit's Ada.\n\nWould <you>?",
  reminder: false,
  url: "https://acme.papertwig.link/testimonial?i=1&t=2",
  unsubscribeUrl: "https://acme.papertwig.link/testimonial/unsubscribe?i=1&t=3",
};

describe("testimonialInviteEmail", () => {
  it("carries the owner's words as text, the customer's link and a way to stop", () => {
    const { subject, text, html } = testimonialInviteEmail(input);
    expect(subject).toBe("Would you leave Acme <Inc> a testimonial?");
    expect(text).toContain("Hi,\nit's Ada.\n\nWould <you>?");
    expect(text).toContain(`Write a testimonial: ${input.url}`);
    expect(text).toContain(input.unsubscribeUrl);
    expect(html).toContain("<p>Hi,<br>it&#39;s Ada.</p>");
    expect(html).toContain("<p>Would &lt;you&gt;?</p>");
    expect(html).toContain('href="https://acme.papertwig.link/testimonial?i=1&amp;t=2"');
    expect(html).toContain("Unsubscribe from Acme &lt;Inc&gt;’s requests");
    expect(html).not.toContain("<Inc>");
  });

  it("says when it is the reminder", () => {
    const { subject, text } = testimonialInviteEmail({ ...input, reminder: true });
    expect(subject).toBe("Reminder: would you leave Acme <Inc> a testimonial?");
    expect(text.startsWith("A reminder, in case you missed this:\n\nHi,")).toBe(true);
  });
});

import type { EmailRun } from "@papertwig/core/form-access";
import { describe, expect, it } from "vitest";
import { fromDoc, secureLink, toDoc } from "./email-doc.ts";

const label = (id: string) => `<${id}>`;

describe("the thank-you email's document", () => {
  it("comes back from the editor as it went in, tokens as chips", () => {
    const lines: EmailRun[][] = [
      [{ text: "Hi {{q:name}}, " }, { text: "{{form}}", bold: true, italic: true }],
      [],
      [{ text: "us", link: "https://acme.test/" }],
    ];
    const doc = toDoc(lines, label);
    expect(doc.content?.[0]?.content?.[1]).toEqual({
      type: "mention",
      attrs: { id: "q:name", label: "<q:name>" },
    });
    expect(fromDoc(doc)).toEqual(lines);
  });

  it("drops control characters, unsafe links and empty lines at the end", () => {
    const marks = [{ type: "link", attrs: { href: "http://x.test" } }];
    const doc = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "a\tb\u0007", marks }] },
        { type: "paragraph" },
      ],
    };
    expect(fromDoc(doc)).toEqual([[{ text: "a b" }]]);
  });
});

it("secureLink takes https addresses and adds a missing https://", () => {
  expect(secureLink(" acme.com/help ")).toBe("https://acme.com/help");
  expect(secureLink("https://acme.com")).toBe("https://acme.com/");
  for (const bad of [
    "http://acme.com",
    "javascript:alert(1)",
    "mailto:a@b.co",
    "acme",
    "",
    "a b",
  ]) {
    expect(secureLink(bad), bad).toBeNull();
  }
});

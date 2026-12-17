import { describe, expect, it } from "vitest";
import {
  buildExport,
  CreateWorkspaceInput,
  canManageWorkspace,
  deleteConfirmed,
  exportFileName,
  isProfileImage,
  newAccountName,
  PROFILE_IMAGE_MAX,
  peopleLabel,
  RenameWorkspaceInput,
  UpdateProfileInput,
  type WorkspaceRecords,
  workspaceLimitMessage,
} from "./workspace.ts";

describe("isProfileImage", () => {
  it("allows no image or an https URL up to the limit", () => {
    expect(isProfileImage(null)).toBe(true);
    expect(isProfileImage("https://lh3.googleusercontent.com/a/abc=s96-c")).toBe(true);
    const long = `https://example.test/${"a".repeat(PROFILE_IMAGE_MAX)}`.slice(
      0,
      PROFILE_IMAGE_MAX,
    );
    expect(isProfileImage(long)).toBe(true);
    expect(isProfileImage(`${long}a`)).toBe(false);
  });

  it("refuses other schemes, non-URLs and non-strings", () => {
    for (const value of [
      "http://example.test/a.png",
      "javascript:alert(1)",
      "data:image/svg+xml,<svg/>",
      "//example.test/a.png",
      "",
      "not a url",
      undefined,
      42,
      { url: "https://example.test" },
    ]) {
      expect(isProfileImage(value)).toBe(false);
    }
  });
});

describe("newAccountName", () => {
  it("trims, cuts to 60 characters and never fails", () => {
    expect(newAccountName("  Ada Lovelace  ")).toBe("Ada Lovelace");
    expect(newAccountName("a".repeat(500))).toBe("a".repeat(60));
    expect(newAccountName(undefined)).toBe("");
    expect(newAccountName({ a: 1 })).toBe("");
  });

  it("does not leave half of an emoji at the cut", () => {
    const name = newAccountName(`${"a".repeat(59)}🐦`);
    expect(name).toBe("a".repeat(59));
    expect(UpdateProfileInput.safeParse({ name: `${"a".repeat(58)}🐦` }).success).toBe(true);
  });
});

const at = new Date("2026-12-07T10:00:00.000Z");

const records: WorkspaceRecords = {
  workspace: { id: "ws-1", name: "Acme", createdAt: at },
  members: [{ name: "Ada", email: "ada@example.test", role: "owner", joinedAt: at }],
  projects: [{ id: "p-1", name: "Launch", slug: "launch", createdAt: at }],
  forms: [
    {
      id: "f-1",
      projectId: "p-1",
      name: "Sign up",
      slug: "sign-up",
      status: "published",
      draft: { layout: "steps", questions: [] },
      publishedVersionId: "v-1",
      createdAt: at,
      updatedAt: at,
    },
  ],
  formVersions: [
    { id: "v-1", formId: "f-1", number: 1, schema: { layout: "single" }, createdAt: at },
  ],
  usage: [{ metric: "responses", period: "2026-12", count: 3 }],
};

describe("names", () => {
  for (const schema of [RenameWorkspaceInput, CreateWorkspaceInput, UpdateProfileInput]) {
    it("trims, and refuses empty, whitespace only and over 60 characters", () => {
      expect(schema.parse({ name: "  Acme  " })).toEqual({ name: "Acme" });
      expect(schema.safeParse({ name: "" }).success).toBe(false);
      expect(schema.safeParse({ name: "   " }).success).toBe(false);
      expect(schema.safeParse({ name: "a".repeat(60) }).success).toBe(true);
      expect(schema.safeParse({ name: "a".repeat(61) }).success).toBe(false);
      expect(schema.parse({ name: "Ünïcode 🐦 עברית" }).name).toBe("Ünïcode 🐦 עברית");
    });
  }
});

describe("canManageWorkspace", () => {
  it("allows only the owner", () => {
    expect(canManageWorkspace("owner")).toBe(true);
    expect(canManageWorkspace("admin")).toBe(false);
    expect(canManageWorkspace("member")).toBe(false);
    expect(canManageWorkspace("")).toBe(false);
  });
});

describe("deleteConfirmed", () => {
  it("needs the exact name, ignoring outer spaces", () => {
    expect(deleteConfirmed("Acme", "Acme")).toBe(true);
    expect(deleteConfirmed("  Acme ", "Acme")).toBe(true);
    expect(deleteConfirmed("acme", "Acme")).toBe(false);
    expect(deleteConfirmed("", "Acme")).toBe(false);
  });
});

describe("buildExport", () => {
  it("has exactly the listed fields and ISO dates", () => {
    const site = { protocol: "https:", hostSuffix: ".papertwig.link" } as const;
    const data = buildExport(records, "free", at, site);
    expect(data).toEqual({
      exportedAt: "2026-12-07T10:00:00.000Z",
      workspace: { id: "ws-1", name: "Acme", plan: "free", createdAt: "2026-12-07T10:00:00.000Z" },
      members: [
        { name: "Ada", email: "ada@example.test", role: "owner", joinedAt: at.toISOString() },
      ],
      projects: [
        {
          id: "p-1",
          name: "Launch",
          address: "launch.papertwig.link",
          createdAt: at.toISOString(),
        },
      ],
      forms: [
        {
          id: "f-1",
          projectId: "p-1",
          name: "Sign up",
          slug: "sign-up",
          status: "published",
          draft: { layout: "steps", questions: [] },
          publishedVersionId: "v-1",
          createdAt: at.toISOString(),
          updatedAt: at.toISOString(),
        },
      ],
      formVersions: [
        {
          id: "v-1",
          formId: "f-1",
          number: 1,
          schema: { layout: "single" },
          createdAt: at.toISOString(),
        },
      ],
      usage: [{ metric: "responses", period: "2026-12", count: 3 }],
    });
  });
});

describe("exportFileName", () => {
  it("names the file by day", () => {
    expect(exportFileName(at)).toBe("papertwig-export-2026-12-07.json");
  });
});

describe("workspaceLimitMessage", () => {
  it("names the limit and how many are owned", () => {
    expect(workspaceLimitMessage(1, 1)).toBe(
      "Your plan allows 1 workspace and you own 1. Delete one, or change your plan, to make another.",
    );
    expect(workspaceLimitMessage(3, 5)).toContain("allows 3 workspaces and you own 5.");
  });
});

describe("peopleLabel", () => {
  it("says just you, or how many", () => {
    expect(peopleLabel(1)).toBe("just you");
    expect(peopleLabel(2)).toBe("2 people");
  });
});

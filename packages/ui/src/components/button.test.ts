import { describe, expect, it } from "vitest";
import { buttonVariants } from "./button.tsx";

// Links styled as buttons get their classes from buttonVariants without Button's own merge,
// so it must merge too: otherwise the base's transparent border hides the outline.
describe("buttonVariants", () => {
  it("lets the outline variant's border win over the base's", () => {
    const classes = buttonVariants({ variant: "outline" }).split(" ");
    expect(classes).toContain("border-foreground");
    expect(classes).not.toContain("border-transparent");
  });

  it("keeps the transparent border on the default variant", () => {
    expect(buttonVariants().split(" ")).toContain("border-transparent");
  });
});

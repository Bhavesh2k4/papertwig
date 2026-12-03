import { describe, expect, it } from "vitest";
import worker from "./index.ts";

describe("jobs worker fetch", () => {
  it("answers every request with 404", async () => {
    const res = worker.fetch();
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("Not found");
  });
});

import { expect, test } from "@playwright/test";

// Built Workers (vite preview). There is no cf-ray locally, so request IDs are UUIDs.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const apps = [
  { name: "app", url: "http://localhost:4301" },
  { name: "pages", url: "http://localhost:4302" },
];

for (const app of apps) {
  test(`${app.name} health route answers ok and is never cached`, async ({ request }) => {
    const res = await request.get(`${app.url}/api/health`);
    expect(res.status()).toBe(200);
    expect(res.headers()["cache-control"]).toBe("no-store");
    expect(await res.json()).toEqual({ status: "ok" });
    expect((await request.head(`${app.url}/api/health`)).status()).toBe(200);
  });

  test(`${app.name} gives each response its own request ID`, async ({ request }) => {
    const home = await request.get(`${app.url}/`);
    const missing = await request.get(`${app.url}/does-not-exist`);
    expect(missing.status()).toBe(404);
    const ids = [home.headers()["x-request-id"], missing.headers()["x-request-id"]];
    for (const id of ids) expect(id).toMatch(UUID);
    expect(ids[0]).not.toBe(ids[1]);
  });

  test(`${app.name} replaces a request ID sent by the client`, async ({ request }) => {
    const res = await request.get(`${app.url}/`, { headers: { "x-request-id": "forged" } });
    expect(res.headers()["x-request-id"]).toMatch(UUID);
  });
}

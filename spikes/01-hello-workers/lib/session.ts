import { env } from "cloudflare:workers";
import { headers } from "next/headers";
import { withDb } from "@/db/client.ts";
import { type Auth, createAuth } from "./auth.ts";
import { sendMagicLinkEmail } from "./email.ts";

// Spike only: in apps/ the bindings belong in packages/platform.
export function withAuth<T>(fn: (auth: Auth) => Promise<T>): Promise<T> {
  return withDb((db) =>
    fn(createAuth(db, { baseURL: env.BETTER_AUTH_URL, secret: env.BETTER_AUTH_SECRET, sendMagicLink: sendMagicLinkEmail })),
  );
}

export async function getSession() {
  const h = await headers();
  return withAuth((auth) => auth.api.getSession({ headers: h }));
}

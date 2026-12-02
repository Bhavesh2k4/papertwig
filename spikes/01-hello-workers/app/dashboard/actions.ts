"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createWorkspace } from "@/lib/auth.ts";
import { withAuth } from "@/lib/session.ts";

// Each action reads the session from the request itself (vinext GHSA-8969-277p-8rrm).

export async function createWorkspaceAction(formData: FormData): Promise<void> {
  const h = await headers();
  const result = await withAuth((auth) => createWorkspace(auth, h, { name: formData.get("name") }));
  if (!result.ok && result.error === "unauthenticated") redirect("/sign-in");
  redirect(result.ok ? "/dashboard?created=1" : `/dashboard?error=${result.error}`);
}

export async function signOutAction(): Promise<void> {
  const h = await headers();
  const out = await withAuth(async (auth) => {
    if (!(await auth.api.getSession({ headers: h }))) return null;
    return auth.api.signOut({ headers: h, returnHeaders: true });
  });
  // Clear the cookies Better Auth cleared, with the same attributes (__Secure- needs Secure).
  const jar = await cookies();
  for (const line of out?.headers.getSetCookie() ?? []) {
    const name = line.split("=")[0];
    if (name) jar.set(name, "", { maxAge: 0, path: "/", httpOnly: true, secure: true, sameSite: "lax" });
  }
  redirect("/sign-in");
}

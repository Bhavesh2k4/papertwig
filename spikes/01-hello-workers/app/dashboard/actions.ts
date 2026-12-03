"use server";

import { env } from "cloudflare:workers";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createWorkspace } from "@/lib/auth.ts";
import { billingProvider } from "@/lib/billing/index.ts";
import { withAuth } from "@/lib/session.ts";

// Each action reads the session from the request itself (vinext GHSA-8969-277p-8rrm).

export async function createWorkspaceAction(formData: FormData): Promise<void> {
  const h = await headers();
  const result = await withAuth((auth) => createWorkspace(auth, h, { name: formData.get("name") }));
  if (!result.ok && result.error === "unauthenticated") redirect("/sign-in");
  redirect(result.ok ? "/dashboard?created=1" : `/dashboard?error=${result.error}`);
}

// Slice 7 probe. The workspace is the session's active workspace, checked against the
// user's memberships; nothing from the form is used.
export async function startCheckoutAction(): Promise<void> {
  const h = await headers();
  const target = await withAuth(async (auth) => {
    const session = await auth.api.getSession({ headers: h });
    if (!session) return "unauthenticated" as const;
    const active = session.session.activeOrganizationId;
    const mine = await auth.api.listOrganizations({ headers: h });
    if (!active || !mine.some((w) => w.id === active)) return "no_workspace" as const;
    return { workspaceId: active, email: session.user.email };
  });
  if (target === "unauthenticated") redirect("/sign-in");
  if (target === "no_workspace") redirect("/dashboard?error=no_workspace");
  let url: string;
  try {
    const returnUrl = new URL("/dashboard?billing=returned", env.BETTER_AUTH_URL).toString();
    ({ url } = await billingProvider().createCheckout({ workspaceId: target.workspaceId, customerEmail: target.email, returnUrl }));
  } catch (err) {
    const e = err as { name?: unknown; status?: unknown };
    console.error(JSON.stringify({ op: "billing.checkout", requestId: crypto.randomUUID(), name: e?.name, status: e?.status }));
    redirect("/dashboard?error=checkout_failed");
  }
  redirect(url);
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

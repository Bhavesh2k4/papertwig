import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { withAuth } from "@/lib/session.ts";
import { createWorkspaceAction, signOutAction, startCheckoutAction } from "./actions.ts";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  invalid: "Enter a name of 1 to 60 characters with at least one letter or digit.",
  slug_taken: "That workspace name is taken. Try another.",
  no_workspace: "Create or select a workspace before starting a checkout.",
  checkout_failed: "Could not start the checkout. Try again in a minute.",
};

export default async function Dashboard({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const h = await headers();
  const data = await withAuth(async (auth) => {
    const session = await auth.api.getSession({ headers: h });
    if (!session) return null;
    return { email: session.user.email, workspaces: await auth.api.listOrganizations({ headers: h }) };
  });
  if (!data) redirect("/sign-in");
  const { error, created, billing } = await searchParams;
  const message = error ? ERRORS[error] : undefined;

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-6 p-6">
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      <p data-testid="signed-in-as">Signed in as {data.email}</p>
      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">Workspaces</h2>
        {data.workspaces.length === 0 ? (
          <p>No workspaces yet. Create your first one below.</p>
        ) : (
          <ul data-testid="workspaces" className="list-disc pl-6">
            {data.workspaces.map((w) => (
              <li key={w.id}>
                {w.name} ({w.slug})
              </li>
            ))}
          </ul>
        )}
        <form action={createWorkspaceAction} className="flex flex-col gap-2">
          <label htmlFor="name">Workspace name</label>
          <input id="name" name="name" required maxLength={60} className="border px-2 py-1" />
          <button type="submit" className="border px-2 py-1">
            Create workspace
          </button>
        </form>
        {created && <p role="status">Workspace created.</p>}
        {message && <p role="alert">{message}</p>}
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">Billing probe (test mode)</h2>
        <form action={startCheckoutAction}>
          <button type="submit" className="border px-2 py-1">
            Test checkout
          </button>
        </form>
        {billing === "returned" && <p role="status">Back from checkout. The webhook updates the subscription.</p>}
      </section>
      <form action={signOutAction}>
        <button type="submit" className="border px-2 py-1">
          Sign out
        </button>
      </form>
    </main>
  );
}

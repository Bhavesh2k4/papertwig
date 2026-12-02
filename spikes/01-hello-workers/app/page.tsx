import { ActionForm } from "./action-form";

export default function Home() {
  const renderedAt = new Date().toISOString();
  const onServer = typeof window === "undefined";

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-6 p-6">
      <h1 className="text-2xl font-semibold">Papertwig spike 01: Hello Workers</h1>
      <section>
        <h2 className="font-semibold">Server Component</h2>
        <p data-testid="rsc">
          rendered-on-server={String(onServer)} at={renderedAt}
        </p>
      </section>
      <section>
        <h2 className="font-semibold">Route handler</h2>
        <a href="/api/hello" className="underline">
          /api/hello
        </a>
      </section>
      <section>
        <h2 className="font-semibold">Server Action</h2>
        <ActionForm />
      </section>
    </main>
  );
}

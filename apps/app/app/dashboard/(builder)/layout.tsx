// The form builder and its responses fill the screen, with no app sidebar (builder
// refresh). Their own top bar leads back to the forms list. Pages check the session
// themselves (AGENTS.md).
export default function BuilderLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div data-tool="forms" className="min-h-dvh bg-background">
      {children}
    </div>
  );
}

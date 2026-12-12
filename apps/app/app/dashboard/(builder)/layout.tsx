// The form builder and its responses fill the screen, with no app sidebar (builder
// refresh). Their own top bar leads back to the forms list. Pages check the session
// themselves (AGENTS.md). Neutral ink, as in the owner's builder handoff: only the
// question-type tiles carry colour.
export default function BuilderLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <div className="min-h-dvh bg-background">{children}</div>;
}

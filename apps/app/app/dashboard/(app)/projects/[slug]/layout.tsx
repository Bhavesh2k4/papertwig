import { withProject } from "../../../project-context";

// The project check runs here too: vinext probes layouts before it streams, so an address
// in another workspace, or none, answers 404. In the page alone it would come after the
// (app) loading boundary had sent the shell: a 200 showing "not found". Each page still
// checks the project itself.
export default async function ProjectLayout({
  children,
  params,
}: Readonly<{ children: React.ReactNode; params: Promise<{ slug: string }> }>) {
  const { slug } = await params;
  await withProject(slug, async () => null);
  return children;
}

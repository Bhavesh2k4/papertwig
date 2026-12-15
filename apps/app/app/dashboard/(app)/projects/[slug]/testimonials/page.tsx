import type { Metadata } from "next";
import { withProject } from "../../../../project-context";
import { ToolPlaceholder } from "../../../../tool-placeholder";

export const metadata: Metadata = { title: "Dandelion Testimonials" };

export default async function TestimonialsPage({ params }: { params: Promise<{ slug: string }> }) {
  // Checks the project is this workspace's, as every project page does.
  await withProject((await params).slug, async () => null);
  return <ToolPlaceholder tool="testimonials" emptyTitle="No testimonials yet" />;
}

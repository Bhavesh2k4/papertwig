import type { Metadata } from "next";
import { ToolPlaceholder } from "../tool-placeholder";

export const metadata: Metadata = { title: "Parrot Wall" };

export default function TestimonialsPage() {
  return (
    <ToolPlaceholder
      tool="testimonials"
      emptyTitle="No testimonials yet"
      action="Collect testimonials"
    />
  );
}

import type { Metadata } from "next";
import { ToolPlaceholder } from "../tool-placeholder";

export const metadata: Metadata = { title: "Owl Board" };

export default function FeedbackPage() {
  return <ToolPlaceholder tool="feedback" emptyTitle="No ideas yet" action="Add an idea" />;
}

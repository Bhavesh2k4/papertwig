import type { Metadata } from "next";
import { ToolPlaceholder } from "../tool-placeholder";

export const metadata: Metadata = { title: "Magpie Forms" };

export default function FormsPage() {
  return <ToolPlaceholder tool="forms" emptyTitle="No forms yet" action="Create a form" />;
}

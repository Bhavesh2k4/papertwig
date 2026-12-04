import { Card, CardDescription, CardHeader, CardTitle } from "@papertwig/ui/components/card";
import { PageHeader } from "@papertwig/ui/components/page-header";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" description="Your workspace, members and plan." />
      <Card variant="flat">
        <CardHeader>
          <CardTitle>Nothing to set yet</CardTitle>
          <CardDescription>Workspace settings are coming soon.</CardDescription>
        </CardHeader>
      </Card>
    </>
  );
}

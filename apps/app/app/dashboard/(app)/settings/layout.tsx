import { PageHeader } from "@papertwig/ui/components/page-header";
import { SettingsTabs } from "./settings-tabs";

// Every settings page: the heading and the section tabs, then the page.
export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid gap-6">
      <PageHeader title="Settings" description="For everyone in this workspace." />
      <SettingsTabs />
      {children}
    </div>
  );
}

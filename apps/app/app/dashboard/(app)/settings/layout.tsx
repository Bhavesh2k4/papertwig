import { PageFrame } from "../../page-frame";
import { SettingsTabs } from "./settings-tabs";

// Every settings page: the top bar ("Settings"), the section tabs, then the page.
export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <PageFrame>
      <SettingsTabs />
      {children}
    </PageFrame>
  );
}

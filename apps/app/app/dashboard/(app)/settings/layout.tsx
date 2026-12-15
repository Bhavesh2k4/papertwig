import { SettingsTabs } from "./settings-tabs";

// Every settings page: the section tabs, then the page, centred at most 1000px wide.
export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto grid w-full max-w-[1000px] gap-6">
      <SettingsTabs />
      {children}
    </div>
  );
}

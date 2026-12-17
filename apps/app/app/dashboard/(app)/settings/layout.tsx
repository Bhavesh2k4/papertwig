import { canManageWorkspace } from "@papertwig/core";
import { withWorkspace } from "@/lib/server.ts";
import { PageFrame } from "../../page-frame";
import { SettingsTabs } from "./settings-tabs";

// Every settings page: the top bar ("Settings"), the section tabs, then the page. A member
// sees General and People only; the owner's pages also send a member away themselves.
export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const owner = await withWorkspace(async ({ workspace }) => canManageWorkspace(workspace.role));
  return (
    <PageFrame>
      <SettingsTabs owner={owner} />
      {children}
    </PageFrame>
  );
}

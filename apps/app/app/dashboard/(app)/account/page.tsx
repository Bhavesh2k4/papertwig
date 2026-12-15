import { PageHeader } from "@papertwig/ui/components/page-header";
import type { Metadata } from "next";
import { avatarSrc } from "@/lib/avatar.ts";
import { withWorkspace } from "@/lib/server.ts";
import { UserAvatar } from "../../user-avatar";
import { Group, Row } from "../settings/rows";
import { ProfileName } from "../settings/settings-forms";

export const metadata: Metadata = { title: "Account settings" };
export const dynamic = "force-dynamic";

// Your own settings, the same in every workspace: photo, name and sign-in address.
export default async function AccountPage() {
  const user = await withWorkspace(async ({ user }) => user);
  return (
    <div className="grid gap-6">
      <PageHeader title="Account settings" description="Only you see these." />
      <Group label="Profile">
        <Row title="Photo">
          <UserAvatar src={avatarSrc(user)} size={36} className="size-9" />
        </Row>
        <ProfileName name={user.name} />
        <Row title="Email" description="You sign in with this address.">
          <span className="min-w-0 text-sm break-all text-muted-foreground">{user.email}</span>
        </Row>
      </Group>
    </div>
  );
}

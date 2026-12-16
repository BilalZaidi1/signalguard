import { SlackForm, WorkspaceSettingsForm } from "@/components/dashboard/forms";
import { Card, PageHeader, Sheet } from "@/components/dashboard/ui";
import { getWorkspaceContext } from "@/lib/workspace";

export default async function SettingsPage() {
  const { workspace, isOwner } = await getWorkspaceContext();
  return (
    <div>
      <PageHeader title="Settings" subtitle="Workspace details, alert destinations and the weekly digest." />
      <Sheet className="max-w-3xl space-y-3">
      <Card title="Workspace">
        <WorkspaceSettingsForm name={workspace.name} timezone={workspace.digest_timezone} dayHour={workspace.digest_day_hour} canEdit={isOwner} />
      </Card>
      <Card title="Slack alerts">
        <SlackForm connected={Boolean(workspace.slack_webhook_url_enc)} canEdit={isOwner} />
      </Card>
      <Card title="Email">
        <p className="text-[13px] text-ink-secondary">Incident alerts and the weekly digest go to every workspace member's sign-in email.</p>
      </Card>
      </Sheet>
    </div>
  );
}

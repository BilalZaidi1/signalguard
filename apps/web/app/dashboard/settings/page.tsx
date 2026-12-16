import { EmailAlertsForm, SlackForm, TestAlertButton, WorkspaceSettingsForm } from "@/components/dashboard/forms";
import { Card, PageHeader, Sheet } from "@/components/dashboard/ui";
import { isEmailConfigured } from "@/lib/email";
import { getWorkspaceContext } from "@/lib/workspace";

export default async function SettingsPage() {
  const { workspace, isOwner, user } = await getWorkspaceContext();
  const emailReady = isEmailConfigured();
  const slackConnected = Boolean(workspace.slack_webhook_url_enc);
  return (
    <div>
      <PageHeader title="Settings" subtitle="Workspace details, alert destinations and the weekly digest." />
      <Sheet className="max-w-3xl space-y-3">
        <Card title="Workspace">
          <WorkspaceSettingsForm name={workspace.name} timezone={workspace.digest_timezone} dayHour={workspace.digest_day_hour} canEdit={isOwner} />
        </Card>
        <Card title="Slack alerts">
          <SlackForm connected={slackConnected} canEdit={isOwner} />
          {slackConnected && (
            <div className="mt-4 border-t border-border-hairline pt-4">
              <TestAlertButton channel="slack" />
            </div>
          )}
        </Card>
        <Card title="Email alerts">
          <p className="mb-4 text-[13px] text-ink-secondary">
            Confirmed incidents and recoveries are emailed to every member's sign-in address{user.email ? <>, including <span className="font-medium text-ink-primary">{user.email}</span></> : null}. The Monday digest is sent either way.
          </p>
          <EmailAlertsForm enabled={workspace.email_alerts_enabled !== false} canEdit={isOwner} />
          <div className="mt-4 border-t border-border-hairline pt-4">
            {emailReady ? (
              <TestAlertButton channel="email" />
            ) : (
              <p className="rounded-[14px] bg-status-warning-bg px-4 py-3 text-[13px] text-status-warning">
                Email delivery isn't available yet, so alerts currently go to Slack only. Connect Slack above to get alerts now.
              </p>
            )}
          </div>
        </Card>
      </Sheet>
    </div>
  );
}

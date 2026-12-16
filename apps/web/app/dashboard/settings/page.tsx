import { PLAN_LIMITS } from "@signalguard/core";
import { BrandLogoForm, EmailAlertsForm, SlackForm, TestAlertButton, WorkspaceSettingsForm } from "@/components/dashboard/forms";
import { Card, PageHeader, Sheet } from "@/components/dashboard/ui";
import { safeBrandLogoUrl } from "@/lib/brand-logo";
import { isEmailConfigured } from "@/lib/email";
import { getWorkspaceContext } from "@/lib/workspace";

export default async function SettingsPage() {
  const ctx = await getWorkspaceContext();
  const { workspace, user } = ctx;
  const canEditWorkspace = ctx.can("workspace.manage");
  const canEditAlerts = ctx.can("alerts.manage");
  const branding = PLAN_LIMITS[workspace.plan_tier].statusPages;
  const emailReady = isEmailConfigured();
  const slackConnected = Boolean(workspace.slack_webhook_url_enc);
  return (
    <div className="max-w-3xl">
      <PageHeader title="Settings" subtitle="Workspace details, alert destinations, branding and the weekly digest." />
      <Sheet className="space-y-3">
        {(!canEditWorkspace || !canEditAlerts) && (
          <p className="rounded-[14px] bg-subtle px-4 py-3 text-[13px] text-ink-secondary">
            Your role ({ctx.roleName}) can't change {!canEditWorkspace && !canEditAlerts ? "these settings" : !canEditWorkspace ? "the workspace details or logo" : "alert settings"}.
            See what each role can do on the <a href="/dashboard/team/roles" className="font-semibold text-forest underline">Roles</a> page.
          </p>
        )}
        <Card title="Workspace">
          <WorkspaceSettingsForm name={workspace.name} timezone={workspace.digest_timezone} dayHour={workspace.digest_day_hour} canEdit={canEditWorkspace} />
        </Card>
        <Card title="Your logo">
          {branding ? (
            <>
              <p className="mb-4 text-[13px] text-ink-secondary">Shown at the top of your client status pages and in the weekly digest.</p>
              <BrandLogoForm logoUrl={safeBrandLogoUrl(workspace.brand_logo_url)} workspaceName={workspace.name} canEdit={canEditWorkspace} />
            </>
          ) : (
            <p className="text-[14px] text-ink-secondary">
              Put your logo on client status pages and the weekly digest. Available on{" "}
              <a className="font-semibold text-forest underline" href="/dashboard/billing">Agency and Scale</a>.
            </p>
          )}
        </Card>
        <Card title="Slack alerts">
          <SlackForm connected={slackConnected} canEdit={canEditAlerts} />
          {slackConnected && canEditAlerts && (
            <div className="mt-4 border-t border-border-hairline pt-4">
              <TestAlertButton channel="slack" />
            </div>
          )}
        </Card>
        <Card title="Email alerts">
          <p className="mb-4 text-[13px] text-ink-secondary">
            Confirmed incidents and recoveries are emailed to every member's sign-in address{user.email ? <>, including <span className="font-medium text-ink-primary">{user.email}</span></> : null}. The Monday digest is sent either way.
          </p>
          <EmailAlertsForm enabled={workspace.email_alerts_enabled !== false} canEdit={canEditAlerts} />
          <div className="mt-4 border-t border-border-hairline pt-4">
            {emailReady ? (
              canEditAlerts ? <TestAlertButton channel="email" /> : <p className="text-[13px] text-ink-tertiary">Email alerts are delivered to every member.</p>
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

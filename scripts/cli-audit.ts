import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { runThreeStateAudit } from "../workers/auditor/src/engine/auditor.ts";
import type { ThreeStateAuditReport } from "../packages/core/src/types.ts";

function renderBauhausHtmlReport(report: ThreeStateAuditReport): string {
  const scoreColor =
    report.health_score >= 90 ? "#059669" : report.health_score >= 60 ? "#D97706" : "#DC2626";

  const renderEvents = (events: ThreeStateAuditReport["consent_results"]["pre_consent"]["events"]) =>
    events.length === 0
      ? `<p style="color:#71717A;font-size:13px;">No tracking hits detected in this state.</p>`
      : events
          .map(
            (e) => `
        <div style="border:1px solid #E4E4E7;border-radius:6px;padding:10px;margin-bottom:8px;background:#FAFAFA;">
          <div style="font-weight:600;font-size:13px;">${e.vendor.toUpperCase()} · ${e.event_name}</div>
          <div style="font-family:monospace;font-size:12px;color:#52525B;margin-top:4px;">
            Tag: ${e.tag_id} ${e.event_id ? `| eid: ${e.event_id}` : ""}
            ${e.consent_mode_v2?.gcs ? `| gcs: ${e.consent_mode_v2.gcs}` : ""}
            ${e.consent_mode_v2?.gcd ? `| gcd: ${e.consent_mode_v2.gcd}` : ""}
          </div>
        </div>`
          )
          .join("");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>SignalGuard Audit — ${report.hostname}</title>
  <style>
    body { font-family: Inter, system-ui, sans-serif; background:#FAFAFA; color:#09090B; margin:0; padding:32px; }
    .wrap { max-width:1120px; margin:0 auto; }
    .card { background:#FFF; border:1px solid #E4E4E7; border-radius:10px; padding:24px; margin-bottom:20px; }
    .grid { display:grid; grid-template-columns:repeat(3,1fr); gap:16px; }
    .pill { display:inline-block; padding:3px 8px; border-radius:6px; font-size:11px; font-weight:600; text-transform:uppercase; }
    .critical { background:#FEF2F2; color:#DC2626; border:1px solid #FECACA; }
    .warning { background:#FFFBEB; color:#D97706; border:1px solid #FDE68A; }
    .mono { font-family: ui-monospace, SFMono-Regular, monospace; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card" style="display:flex;justify-content:space-between;align-items:center;">
      <div>
        <div style="font-size:11px;font-weight:600;letter-spacing:0.06em;color:#71717A;">SIGNALGUARD 3-STATE AUDIT</div>
        <h1 style="margin:6px 0 4px;font-size:24px;">${report.hostname}</h1>
        <div style="font-size:13px;color:#52525B;">CMP: <strong>${report.cmp_detected ?? "None Detected"}</strong> · Duration: ${(report.duration_ms / 1000).toFixed(1)}s</div>
      </div>
      <div style="text-align:right;">
        <div class="mono" style="font-size:48px;font-weight:700;line-height:1;color:${scoreColor};">${report.health_score}</div>
        <div style="font-size:12px;font-weight:600;color:${scoreColor};text-transform:uppercase;margin-top:4px;">${report.status}</div>
      </div>
    </div>

    ${
      report.findings.length > 0
        ? `<div class="card">
            <h2 style="margin:0 0 12px;font-size:16px;">Detected Issues (${report.findings.length})</h2>
            ${report.findings
              .map(
                (f) => `<div style="padding:10px 0;border-top:1px solid #E4E4E7;">
                  <span class="pill ${f.severity}">${f.code} (${f.deduction})</span>
                  <div style="margin-top:6px;font-size:14px;">${f.summary}</div>
                </div>`
              )
              .join("")}
          </div>`
        : ""
    }

    <div class="grid">
      <div class="card">
        <div style="font-size:11px;font-weight:600;letter-spacing:0.06em;color:#71717A;margin-bottom:12px;">01 · PRE-CONSENT</div>
        ${renderEvents(report.consent_results.pre_consent.events)}
      </div>
      <div class="card">
        <div style="font-size:11px;font-weight:600;letter-spacing:0.06em;color:#71717A;margin-bottom:12px;">02 · REJECT ALL (${report.consent_results.reject_all.state})</div>
        ${renderEvents(report.consent_results.reject_all.events)}
      </div>
      <div class="card">
        <div style="font-size:11px;font-weight:600;letter-spacing:0.06em;color:#71717A;margin-bottom:12px;">03 · ACCEPT ALL (${report.consent_results.accept_all.state})</div>
        ${renderEvents(report.consent_results.accept_all.events)}
      </div>
    </div>
  </div>
</body>
</html>`;
}

async function main() {
  const targetUrl = process.argv[2];
  if (!targetUrl) {
    console.error("Usage: pnpm audit:live https://example-store.com");
    process.exit(1);
  }

  const browser = await chromium.launch({ headless: true });
  try {
    const report = await runThreeStateAudit(browser, {
      targetUrl,
      region: "eu",
      onPhase: (p) => {
        console.log(`[Step ${p.step}/5] ${p.label} (${(p.elapsed_ms / 1000).toFixed(2)}s)`);
      },
    });

    const outDir = path.resolve("audit-reports");
    await fs.mkdir(outDir, { recursive: true });
    const safeName = report.hostname.replace(/[^a-z0-9.-]/gi, "_");
    const htmlPath = path.join(outDir, `${safeName}.html`);
    const jsonPath = path.join(outDir, `${safeName}.json`);

    await Promise.all([
      fs.writeFile(htmlPath, renderBauhausHtmlReport(report), "utf8"),
      fs.writeFile(jsonPath, JSON.stringify(report, null, 2), "utf8"),
    ]);

    console.log("\n--- AUDIT SUMMARY ---");
    console.log(`Domain:  ${report.hostname}`);
    console.log(`CMP:     ${report.cmp_detected ?? "None Detected"}`);
    console.log(`Score:   ${report.health_score}/100 (${report.status.toUpperCase()})`);
    console.log(`Issues:  ${report.findings.length}`);
    console.log(`HTML:    ${htmlPath}`);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error("Audit Error:", err);
  process.exit(1);
});

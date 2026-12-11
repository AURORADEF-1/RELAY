"use client";

import Link from "next/link";
import { AuthGuard } from "@/components/auth-guard";
import { AdminHealthPanel } from "@/components/admin-health-panel";
import { AdminBroadcastPanel } from "@/components/admin-broadcast-panel";
import { AdminOperatorManagementPanel } from "@/components/admin-operator-management-panel";
import { AdminOversightAccessPanel } from "@/components/admin-oversight-access-panel";
import { AdminOperationsOverview } from "@/components/admin-operations-overview";
import { AdminSessionControlPanel } from "@/components/admin-session-control-panel";
import { AdminAccessGroupsPanel } from "@/components/admin-access-groups-panel";
import { ConsoleIcon } from "@/components/console/console-icon";
import { ConsoleShell } from "@/components/console/console-shell";
import { PageHeader } from "@/components/layout/page-header";

const controlSections = [
  { href: "#overview", label: "Operations overview" },
  { href: "#access-groups", label: "Access Group Guide" },
  { href: "#broadcasts", label: "User announcements" },
  { href: "/front-counter", label: "Front Counter" },
  { href: "#operators", label: "Operator names" },
  { href: "#health", label: "System health" },
  { href: "#sessions", label: "Session tools" },
  { href: "/control/users", label: "Users & Access" },
  { href: "#oversight-access", label: "Oversight access" },
];

export default function ControlPage() {
  return (
    <AuthGuard requiredRole="admin">
      <ConsoleShell
        eyebrow="AssetCare+ administration"
        title="Admin control"
        contentClassName="console-content-admin"
      >
        <div className="admin-control-page">
          <PageHeader
            title="Admin Control"
            description="Monitor operational health, maintain operator reporting, and manage active AssetCare+ sessions from one administrative workspace."
            meta={
              <>
                <span className="relay-live-label"><i /> Live administration data</span>
                <span>Restricted to AssetCare+ administrators</span>
              </>
            }
            actions={
              <>
                <Link href="/control/operations" target="_blank" rel="noreferrer" className="relay-button relay-button-secondary">
                  <ConsoleIcon name="activity" className="h-4 w-4" />
                  Open operations view
                </Link>
                <Link href="/wallboard" target="_blank" rel="noreferrer" className="relay-button relay-button-primary">
                  <ConsoleIcon name="wallboard" className="h-4 w-4" />
                  TV wallboard
                </Link>
              </>
            }
          />

          <nav className="admin-control-subnav" aria-label="Admin control sections">
            {controlSections.map((section) => (
              <a key={section.href} href={section.href}>
                {section.label}
              </a>
            ))}
          </nav>

          <div className="admin-control-workspace">
            <div id="access-groups" className="admin-control-section-anchor">
              <AdminAccessGroupsPanel />
            </div>
            <div id="overview" className="admin-control-section-anchor">
              <AdminOperationsOverview />
            </div>

            <div id="broadcasts" className="admin-control-section-anchor">
              <AdminBroadcastPanel />
            </div>

            <div className="admin-control-support-grid">
              <div id="operators" className="admin-control-section-anchor">
                <AdminOperatorManagementPanel />
              </div>
              <div id="health" className="admin-control-section-anchor">
                <AdminHealthPanel />
              </div>
            </div>

            <div id="sessions" className="admin-control-section-anchor">
              <AdminSessionControlPanel />
            </div>

            <div id="oversight-access" className="admin-control-section-anchor">
              <AdminOversightAccessPanel />
            </div>
          </div>
        </div>
      </ConsoleShell>
    </AuthGuard>
  );
}

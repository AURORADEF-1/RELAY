import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { accessGroupHome, canAccessPath, canUsePage, canViewAllRequests, normalizeAccessGroup } from "@/lib/access-groups";

describe("access groups", () => {
  it("normalizes stored groups safely", () => {
    expect(normalizeAccessGroup("workshop")).toBe("workshop");
    expect(normalizeAccessGroup("unknown")).toBe("fitter");
  });

  it("keeps each non-admin group inside its approved areas", () => {
    expect(canAccessPath("fitter", "/submit")).toBe(true);
    expect(canAccessPath("fitter", "/fleet/map")).toBe(true);
    expect(canAccessPath("fitter", "/fleet/register")).toBe(false);
    expect(canAccessPath("workshop", "/incidents/tasks/completed")).toBe(true);
    expect(canAccessPath("workshop", "/console")).toBe(true);
    expect(canAccessPath("workshop", "/submit")).toBe(true);
    expect(canAccessPath("workshop", "/staff")).toBe(true);
    expect(canAccessPath("office", "/staff")).toBe(true);
    expect(canAccessPath("transport", "/staff")).toBe(true);
    expect(canAccessPath("parts", "/staff")).toBe(false);
    for (const route of ["/assets", "/assets/inbox", "/fleet", "/fleet/map", "/fleet/register", "/fleet/trips", "/fleet/scheduler"]) {
      expect(canAccessPath("workshop", route)).toBe(true);
      expect(canAccessPath("transport", route)).toBe(true);
      expect(canAccessPath("office", route)).toBe(true);
    }
    expect(canAccessPath("workshop", "/admin")).toBe(false);
    expect(canAccessPath("parts", "/parts-knowledge")).toBe(true);
    expect(canAccessPath("parts", "/admin")).toBe(true);
    expect(canAccessPath("parts", "/submit")).toBe(true);
    expect(canAccessPath("parts", "/stores")).toBe(true);
    expect(canAccessPath("parts", "/filters")).toBe(true);
    expect(canAccessPath("parts", "/console")).toBe(true);
    expect(canAccessPath("parts", "/my-jobs")).toBe(true);
    expect(canAccessPath("parts", "/completed")).toBe(true);
    expect(canAccessPath("parts", "/reports")).toBe(true);
    expect(canAccessPath("parts", "/control")).toBe(false);
    expect(canAccessPath("transport", "/fleet/trips")).toBe(true);
    expect(canAccessPath("transport", "/console")).toBe(true);
    expect(canAccessPath("transport", "/parts-knowledge")).toBe(false);
    expect(canAccessPath("transport", "/fleet/operations")).toBe(false);
    expect(canAccessPath("office", "/reports")).toBe(true);
    expect(canAccessPath("office", "/console")).toBe(true);
    expect(canAccessPath("office", "/parts-knowledge")).toBe(false);
    expect(canAccessPath("assetcare", "/fleet/register")).toBe(true);
    expect(canAccessPath("assetcare", "/fleet/trips")).toBe(false);
    expect(canAccessPath("front_counter", "/terminal")).toBe(true);
    expect(canAccessPath("front_counter", "/requests")).toBe(false);
    expect(canAccessPath("admin", "/control")).toBe(true);
  });

  it("routes each group to a valid home", () => {
    expect(accessGroupHome("workshop")).toBe("/incidents");
    expect(accessGroupHome("parts")).toBe("/admin");
    expect(accessGroupHome("fitter")).toBe("/requests");
  });

  it("lets every signed-in access group open personal settings", () => {
    for (const group of ["admin", "front_counter", "parts", "workshop", "office", "transport", "fitter", "assetcare"] as const) {
      expect(canAccessPath(group, "/settings")).toBe(true);
    }
  });

  it("keeps page-level checks aligned with the route matrix", () => {
    expect(canUsePage(false, "parts", "/console")).toBe(true);
    expect(canUsePage(false, "parts", "/admin")).toBe(true);
    expect(canUsePage(false, "office", "/console")).toBe(true);
    expect(canUsePage(false, "transport", "/reports")).toBe(true);
    expect(canUsePage(false, "workshop", "/reports")).toBe(true);
    expect(canUsePage(false, "workshop", "/console")).toBe(true);
    expect(canUsePage(false, "fitter", "/console")).toBe(false);
    expect(canUsePage(true, "admin", "/control")).toBe(true);
  });

  it("keeps the Fleet Map in the Fitter permission set", () => {
    expect(canUsePage(false, "fitter", "/fleet")).toBe(true);
    expect(canUsePage(false, "fitter", "/fleet/map")).toBe(true);
    expect(canUsePage(false, "fitter", "/fleet/register")).toBe(false);
  });

  it("keeps Asset Alerts on the shared group guard instead of the legacy admin-only guard", () => {
    const page = readFileSync(resolve(process.cwd(), "app/assets/inbox/page.tsx"), "utf8");
    expect(page).toContain("<AuthGuard>");
    expect(page).not.toContain('requiredRole="admin"');
  });

  it("keeps Workshop Live Queue access aligned with console navigation", () => {
    const shell = readFileSync(
      resolve(process.cwd(), "components/console/console-shell.tsx"),
      "utf8",
    );
    expect(shell).toContain("canAccessPath(effectiveAccessGroup, item.href)");
    expect(shell).not.toContain("const navigationGroups");
  });

  it("only offers role preview to accounts assigned to the Admin access group", () => {
    const shell = readFileSync(
      resolve(process.cwd(), "components/console/console-shell.tsx"),
      "utf8",
    );
    const guard = readFileSync(resolve(process.cwd(), "components/auth-guard.tsx"), "utf8");
    const terminal = readFileSync(resolve(process.cwd(), "app/terminal/page.tsx"), "utf8");
    expect(shell).toContain('const canPreviewRole = assignedAccessGroup === "admin";');
    expect(guard).toContain('const previewRole = accessGroup === "admin"');
    expect(shell).toContain('window.localStorage.removeItem("relay-demo-access-view")');
    expect(guard).toContain('window.localStorage.removeItem("relay-demo-access-view")');
    expect(terminal).not.toContain("Preview access role");
    expect(terminal).not.toContain("relay-demo-access-view");
    expect(shell).not.toContain("isLocalRolePreviewEnabled");
    expect(terminal).not.toContain("isLocalRolePreviewEnabled");
  });

  it("uses an assigned group instead of a conflicting legacy admin role", () => {
    expect(canUsePage(true, "parts", "/admin")).toBe(true);
    expect(canUsePage(true, "parts", "/control/users")).toBe(false);
    expect(canUsePage(true, "fitter", "/control/users")).toBe(false);
    expect(canUsePage(true, null, "/control/users")).toBe(true);
  });

  it("keeps the shared request search for operational groups without granting admin", () => {
    expect(canViewAllRequests(false, "workshop")).toBe(true);
    expect(canViewAllRequests(false, "parts")).toBe(true);
    expect(canViewAllRequests(false, "office")).toBe(true);
    expect(canViewAllRequests(false, "transport")).toBe(true);
    expect(canViewAllRequests(false, "fitter")).toBe(false);
    expect(canViewAllRequests(false, "assetcare")).toBe(false);
  });

  it("lets Workshop open individual machine records for reviewed InspHire context", () => {
    expect(canAccessPath("workshop", "/assets/10000000-0000-4000-8000-000000000001")).toBe(true);
    expect(canAccessPath("transport", "/assets/10000000-0000-4000-8000-000000000001")).toBe(true);
    expect(canAccessPath("office", "/assets/10000000-0000-4000-8000-000000000001")).toBe(true);
  });
});

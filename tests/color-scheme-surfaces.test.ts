import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function source(path: string) {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

describe("scheme-aware feature surfaces", () => {
  it("uses account palette tokens for ROAM map popups", () => {
    const css = source("app/livelink/style.css");
    expect(css).toContain(".fleet-roam-leaflet-popup .leaflet-popup-content-wrapper");
    expect(css).toContain("var(--scheme-sidebar-start)");
    expect(css).toContain("var(--scheme-sidebar-end)");
    expect(css).toContain('.jcb-popup-button[href*="#photos"]{grid-column:1/-1}');
  });

  it("uses account palette tokens for asset and staff branding", () => {
    expect(source("components/assets/workspace.css")).toContain(
      ".asset-record-hero,.asset-inbox-hero",
    );
    expect(source("components/staff/style.css")).toContain(
      "linear-gradient(118deg,var(--scheme-sidebar-end)",
    );
  });

  it("covers shared feature hero surfaces", () => {
    const css = source("app/globals.css");
    expect(css).toContain(".requester-dashboard-header,");
    expect(css).toContain(".admin-control-page .relay-page-header,");
    expect(css).toContain(".relay-ai-header {");
  });

  it("keeps dark fleet cards on the selected account palette", () => {
    const css = source("components/assets/fleet-status.css");
    expect(css).toContain(
      '[data-theme="dark"] .jcb-machine[class*="fleet-card-"]{background:var(--background-panel-strong);color:var(--foreground)}',
    );
    expect(css).not.toContain("background:#17212c");
    expect(css).not.toContain("outline:3px solid #0e7490");
  });
});

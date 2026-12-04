import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { describe, expect, it } from "vitest";
import { VERSION } from "../src/utils/paths.js";
import { UxpHostAdapter } from "../src/adapter/uxp.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");

describe("Phase F — CEP Panel 2.0 Control Room & v2.0.0 Release Alignment", () => {
  it("keeps version 2.0.0 synchronized across server package, plugin manifest, UXP adapter, and CEP panel", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "server/package.json"), "utf-8"));
    const plugin = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "plugin.json"), "utf-8"));
    const manifestXml = fs.readFileSync(path.join(REPO_ROOT, "cep-panel/CSXS/manifest.xml"), "utf-8");
    const panelHtml = fs.readFileSync(path.join(REPO_ROOT, "cep-panel/index.html"), "utf-8");
    const panelJs = fs.readFileSync(path.join(REPO_ROOT, "cep-panel/main.js"), "utf-8");
    const uxpManifest = new UxpHostAdapter().getManifest();

    expect(pkg.version).toBe("2.0.0");
    expect(VERSION).toBe("2.0.0");
    expect(plugin.version).toBe("2.0.0");
    expect(uxpManifest.version).toBe("2.0.0");
    expect(manifestXml).toContain('ExtensionBundleVersion="2.0.0"');
    expect(manifestXml).toContain('Version="2.0.0"');
    expect(panelHtml).toContain("v2.0.0");
    expect(panelJs).toContain('var PANEL_VERSION = "2.0.0"');
  });

  it("renders all 4 Control Room tabs and uses safe DOM manipulation without innerHTML in main.js", () => {
    const panelHtml = fs.readFileSync(path.join(REPO_ROOT, "cep-panel/index.html"), "utf-8");
    const panelJs = fs.readFileSync(path.join(REPO_ROOT, "cep-panel/main.js"), "utf-8");

    for (const tabId of ["tab-live", "tab-jobs", "tab-checkpoints", "tab-controls"]) {
      expect(panelHtml).toContain(`id="${tabId}"`);
    }
    expect(panelHtml).toContain('id="btn-reload-jsx"');
    expect(panelHtml).toContain('id="btn-create-cp"');
    expect(panelHtml).toContain('id="btn-mode-draft"');
    expect(panelHtml).toContain('id="btn-mode-final"');
    expect(panelJs).not.toContain(".innerHTML");
    expect(panelJs).toContain("/jobs/cancel");
    expect(panelJs).toContain("ae_list_checkpoints");
    expect(panelJs).toContain("ae_set_quality_mode");
  });
});

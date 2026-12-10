import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { describe, expect, it } from "vitest";
import { VERSION } from "../src/utils/paths.js";
import { UxpHostAdapter } from "../src/adapter/uxp.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");

describe("Phase F — CEP & UXP Control Room Release Alignment", () => {
  it("keeps version synchronized across server package, plugin manifest, UXP adapter/plugin, and CEP panel", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "server/package.json"), "utf-8"));
    const plugin = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "plugin.json"), "utf-8"));
    const manifestXml = fs.readFileSync(path.join(REPO_ROOT, "cep-panel/CSXS/manifest.xml"), "utf-8");
    const panelHtml = fs.readFileSync(path.join(REPO_ROOT, "cep-panel/index.html"), "utf-8");
    const panelJs = fs.readFileSync(path.join(REPO_ROOT, "cep-panel/main.js"), "utf-8");
    const uxpPluginManifest = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "uxp-plugin/manifest.json"), "utf-8"));
    const uxpHtml = fs.readFileSync(path.join(REPO_ROOT, "uxp-plugin/index.html"), "utf-8");
    const uxpJs = fs.readFileSync(path.join(REPO_ROOT, "uxp-plugin/src/main.js"), "utf-8");
    const uxpManifest = new UxpHostAdapter().getManifest();

    const expected = "2.6.0";
    expect(pkg.version).toBe(expected);
    expect(VERSION).toBe(expected);
    expect(plugin.version).toBe(expected);
    expect(uxpManifest.version).toBe(expected);
    expect(uxpPluginManifest.version).toBe(expected);
    expect(manifestXml).toContain(`ExtensionBundleVersion="${expected}"`);
    expect(manifestXml).toContain(`Version="${expected}"`);
    expect(panelHtml).toContain(`v${expected}`);
    expect(panelJs).toContain(`var PANEL_VERSION = "${expected}"`);
    expect(uxpHtml).toContain(`v${expected}`);
    expect(uxpJs).toContain(`var PANEL_VERSION = "${expected}"`);
  });

  it("renders all 4 Control Room tabs and uses safe DOM manipulation without innerHTML in CEP, UXP, and shared protocol client", () => {
    const panelHtml = fs.readFileSync(path.join(REPO_ROOT, "cep-panel/index.html"), "utf-8");
    const panelJs = fs.readFileSync(path.join(REPO_ROOT, "cep-panel/main.js"), "utf-8");
    const uxpHtml = fs.readFileSync(path.join(REPO_ROOT, "uxp-plugin/index.html"), "utf-8");
    const uxpJs = fs.readFileSync(path.join(REPO_ROOT, "uxp-plugin/src/main.js"), "utf-8");
    const sharedProto = fs.readFileSync(path.join(REPO_ROOT, "shared/protocolClient.js"), "utf-8");

    for (const tabId of ["tab-live", "tab-jobs", "tab-checkpoints", "tab-controls"]) {
      expect(panelHtml).toContain(`id="${tabId}"`);
      expect(uxpHtml).toContain(`id="${tabId}"`);
    }
    expect(panelHtml).toContain('id="btn-reload-jsx"');
    expect(panelHtml).toContain('id="btn-create-cp"');
    expect(panelHtml).toContain('id="btn-mode-draft"');
    expect(panelHtml).toContain('id="btn-mode-final"');
    expect(panelHtml).toContain('id="pairing-banner"');
    expect(uxpHtml).toContain('id="pair-code-input"');
    expect(panelJs).not.toContain(".innerHTML");
    expect(uxpJs).not.toContain(".innerHTML");
    expect(sharedProto).not.toContain(".innerHTML");
    expect(panelJs).toContain("/jobs/cancel");
    expect(panelJs).toContain("ae_list_checkpoints");
    expect(panelJs).toContain("ae_set_quality_mode");
  });
});

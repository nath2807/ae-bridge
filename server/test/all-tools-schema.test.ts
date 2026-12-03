import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { zodToJsonSchema } from "zod-to-json-schema";
import { getToolCatalog } from "../src/tools/registry.js";
import {
  TOOL_METADATA,
  TOOLSET_NAMES,
  getToolMetadata
} from "../src/tools/toolsets.js";
import { renderToolsMarkdown } from "../src/tools/docsGenerator.js";
import {
  validateAllowedPath,
  requireDestructiveConfirm,
  formatUnsupportedVersionError,
  undoGroupName
} from "../src/utils/toolSafety.js";
import {
  collectRegisteredTools,
  generateValidToolInput,
  generateMalformedFieldValue,
  isOptionalOrDefault
} from "./harness/zod-fixtures.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");

describe("Exhaustive Schema, Metadata, Docs & Safety Validation for Every Registered Tool", () => {
  const registeredTools = collectRegisteredTools();

  it("dynamically enumerates every registered MCP tool with no duplicates", () => {
    const catalog = getToolCatalog();
    expect(registeredTools.length).toBeGreaterThanOrEqual(186);
    expect(registeredTools.length).toBe(catalog.length);

    const seen = new Set<string>();
    for (const tool of registeredTools) {
      expect(tool.name, "Tool name must be non-empty").toMatch(/^[a-zA-Z0-9_]+$/);
      expect(seen.has(tool.name), `Duplicate tool registered: '${tool.name}'`).toBe(false);
      seen.add(tool.name);
      expect(tool.description.trim().length, `Missing description for '${tool.name}'`).toBeGreaterThan(5);
    }
  });

  it("converts every registered tool Zod schema cleanly to JSON Schema", () => {
    for (const tool of registeredTools) {
      const paramKeys = Object.keys(tool.schemaShape);

      for (const [paramName, fieldSchema] of Object.entries(tool.schemaShape)) {
        expect(
          fieldSchema && typeof fieldSchema === "object" && "_def" in fieldSchema,
          `Tool '${tool.name}' parameter '${paramName}' is not a valid Zod schema`
        ).toBe(true);
      }

      let jsonSchema: any;
      expect(() => {
        jsonSchema = zodToJsonSchema(tool.zodObject, { name: tool.name });
      }, `zodToJsonSchema failed for '${tool.name}'`).not.toThrow();

      expect(jsonSchema).toBeDefined();
      const rootDef = jsonSchema.definitions?.[tool.name] ?? jsonSchema;
      expect(rootDef.type, `JSON Schema for '${tool.name}' must be type 'object'`).toBe("object");

      const props = rootDef.properties ?? {};
      for (const key of paramKeys) {
        expect(
          key in props,
          `JSON Schema for '${tool.name}' is missing property '${key}'`
        ).toBe(true);
      }
    }
  });

  it("accepts a valid minimal fixture under Zod parsing for every registered tool", () => {
    for (const tool of registeredTools) {
      const validInput = generateValidToolInput(tool);
      const parsed = tool.zodObject.safeParse(validInput);
      expect(
        parsed.success,
        `Valid fixture failed Zod parse for '${tool.name}': ${
          parsed.success ? "" : JSON.stringify(parsed.error.issues)
        } | input=${JSON.stringify(validInput)}`
      ).toBe(true);
    }
  });

  it("rejects malformed/wrong-type inputs under Zod parsing for every parameterized tool", () => {
    let parameterizedToolCount = 0;
    let rejectedFieldCount = 0;

    for (const tool of registeredTools) {
      const entries = Object.entries(tool.schemaShape);
      if (entries.length === 0) continue;

      parameterizedToolCount++;
      const validBase = generateValidToolInput(tool);

      // Verify missing required fields fail parsing when required fields exist
      const requiredKeys = entries
        .filter(([, fieldSchema]) => !isOptionalOrDefault(fieldSchema))
        .map(([k]) => k);
      if (requiredKeys.length > 0) {
        const emptyResult = tool.zodObject.safeParse({});
        expect(
          emptyResult.success,
          `Tool '${tool.name}' has required keys [${requiredKeys.join(", ")}] but accepted empty {}`
        ).toBe(false);
      }

      // Verify every constrained parameter rejects malformed/wrong-type values
      let toolRejectedAtLeastOne = false;
      for (const [paramName, fieldSchema] of entries) {
        const { canReject, badValue } = generateMalformedFieldValue(fieldSchema);
        if (!canReject) continue;

        const malformedPayload = {
          ...validBase,
          [paramName]: badValue
        };
        const result = tool.zodObject.safeParse(malformedPayload);
        expect(
          result.success,
          `Tool '${tool.name}' parameter '${paramName}' unexpectedly accepted malformed value: ${JSON.stringify(
            badValue
          )}`
        ).toBe(false);
        toolRejectedAtLeastOne = true;
        rejectedFieldCount++;
      }

      expect(
        toolRejectedAtLeastOne,
        `Parameterized tool '${tool.name}' did not reject any malformed parameter value`
      ).toBe(true);
    }

    expect(parameterizedToolCount).toBeGreaterThan(150);
    expect(rejectedFieldCount).toBeGreaterThan(400);
  });

  it("enforces complete TOOL_METADATA coverage and safety classification invariants", () => {
    const validToolsets = new Set<string>(TOOLSET_NAMES);
    const registeredNames = new Set<string>(registeredTools.map((t) => t.name));

    for (const tool of registeredTools) {
      const meta = getToolMetadata(tool.name);
      expect(meta, `Missing TOOL_METADATA entry for '${tool.name}'`).toBeDefined();
      expect(validToolsets.has(meta!.toolset), `Invalid toolset '${meta!.toolset}' for '${tool.name}'`).toBe(true);
      expect(typeof meta!.readOnly).toBe("boolean");
      expect(typeof meta!.destructive).toBe("boolean");
      expect(meta!.access).toBe(meta!.readOnly ? "readOnly" : "mutating");

      if (meta!.readOnly) {
        expect(meta!.destructive, `Read-only tool '${tool.name}' must not be marked destructive`).toBe(false);
      }
      if (meta!.destructive) {
        expect(meta!.readOnly, `Destructive tool '${tool.name}' must not be marked readOnly`).toBe(false);
        expect(meta!.access).toBe("mutating");
      }
    }

    // Zero orphan metadata entries
    for (const metaKey of Object.keys(TOOL_METADATA)) {
      expect(
        registeredNames.has(metaKey),
        `Orphan TOOL_METADATA entry '${metaKey}' has no registered tool`
      ).toBe(true);
    }
  });

  it("verifies docs/tools.md is up-to-date with renderToolsMarkdown()", () => {
    const docsPath = path.join(REPO_ROOT, "docs", "tools.md");
    expect(fs.existsSync(docsPath), "docs/tools.md must exist").toBe(true);

    const onDisk = fs.readFileSync(docsPath, "utf-8").replace(/\r\n/g, "\n");
    const generated = renderToolsMarkdown().replace(/\r\n/g, "\n");

    expect(onDisk).toBe(generated);

    for (const tool of registeredTools) {
      expect(onDisk, `docs/tools.md missing section for '${tool.name}'`).toContain(
        `### \`${tool.name}\``
      );
    }
  });

  describe("toolSafety.ts invariants", () => {
    let tmpRoot: string;
    let allowedDir: string;
    let siblingDir: string;
    let outsideDir: string;
    const savedAllowedDirs = process.env.AE_BRIDGE_ALLOWED_DIRS;

    beforeEach(() => {
      tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "ae-schema-safety-"));
      allowedDir = path.join(tmpRoot, "workspace");
      siblingDir = path.join(tmpRoot, "workspace-other");
      outsideDir = path.join(tmpRoot, "outside");

      fs.mkdirSync(allowedDir, { recursive: true });
      fs.mkdirSync(siblingDir, { recursive: true });
      fs.mkdirSync(outsideDir, { recursive: true });
      fs.writeFileSync(path.join(allowedDir, "ok.aep"), "ok", "utf-8");
      fs.writeFileSync(path.join(siblingDir, "secret.aep"), "no", "utf-8");
      fs.writeFileSync(path.join(outsideDir, "secret.aep"), "no", "utf-8");
      delete process.env.AE_BRIDGE_ALLOWED_DIRS;
    });

    afterEach(() => {
      if (savedAllowedDirs !== undefined) {
        process.env.AE_BRIDGE_ALLOWED_DIRS = savedAllowedDirs;
      } else {
        delete process.env.AE_BRIDGE_ALLOWED_DIRS;
      }
      try {
        fs.rmSync(tmpRoot, { recursive: true, force: true });
      } catch {}
    });

    it("enforces path containment, traversal blocking, symlink blocking, and NUL/empty rejection", () => {
      const okFile = path.join(allowedDir, "ok.aep");
      expect(validateAllowedPath(okFile, allowedDir)).toBe(fs.realpathSync(okFile));

      // Non-existent nested write path inside allowed root
      const futureFile = path.join(allowedDir, "out", "render.mp4");
      expect(validateAllowedPath(futureFile, allowedDir)).toBe(
        path.join(fs.realpathSync(allowedDir), "out", "render.mp4")
      );

      // Traversal escape
      expect(() =>
        validateAllowedPath(path.join(allowedDir, "..", "outside", "secret.aep"), allowedDir)
      ).toThrow(/outside AE_BRIDGE_ALLOWED_DIRS/i);

      // Sibling prefix collision
      expect(() =>
        validateAllowedPath(path.join(siblingDir, "secret.aep"), allowedDir)
      ).toThrow(/outside AE_BRIDGE_ALLOWED_DIRS/i);

      // Symlink / junction escape
      const linkPath = path.join(allowedDir, "escape-link");
      fs.symlinkSync(outsideDir, linkPath, process.platform === "win32" ? "junction" : "dir");
      expect(() =>
        validateAllowedPath(path.join(linkPath, "secret.aep"), allowedDir)
      ).toThrow(/outside AE_BRIDGE_ALLOWED_DIRS/i);
      expect(() =>
        validateAllowedPath(path.join(linkPath, "new-dir", "evil.aep"), allowedDir)
      ).toThrow(/outside AE_BRIDGE_ALLOWED_DIRS/i);

      // Invalid path inputs
      expect(() => validateAllowedPath("", allowedDir)).toThrow(/non-empty/i);
      expect(() => validateAllowedPath("bad\0path.aep", allowedDir)).toThrow(/NUL/i);
    });

    it("enforces requireDestructiveConfirm, formatUnsupportedVersionError, and undoGroupName", () => {
      expect(() => requireDestructiveConfirm(undefined, "ae_delete_layer")).toThrow(
        /ae_delete_layer.*confirm=true/i
      );
      expect(() =>
        requireDestructiveConfirm(false, "ae_delete_item", "permanently removes item")
      ).toThrow(/ae_delete_item.*permanently removes item.*confirm=true/i);
      expect(() => requireDestructiveConfirm(true, "ae_delete_layer")).not.toThrow();

      const versionErr = formatUnsupportedVersionError("setTrackMatte", "22.0", "23.0");
      expect(versionErr).toContain("setTrackMatte");
      expect(versionErr).toContain("22.0");
      expect(versionErr).toContain("23.0");

      expect(undoGroupName("ae_add_shape")).toBe("AE Bridge: ae_add_shape");
    });
  });
});

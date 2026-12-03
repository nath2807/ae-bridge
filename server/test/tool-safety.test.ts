import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import {
  validateAllowedPath,
  requireDestructiveConfirm,
  formatUnsupportedVersionError,
  undoGroupName
} from "../src/utils/toolSafety.js";

describe("toolSafety helpers", () => {
  let rootTmp: string;
  let allowedDirA: string;
  let allowedDirB: string;
  let siblingPrefixDir: string;
  let outsideDir: string;
  const originalAllowedDirs = process.env.AE_BRIDGE_ALLOWED_DIRS;

  beforeEach(() => {
    rootTmp = fs.mkdtempSync(path.join(os.tmpdir(), "ae-bridge-safety-"));
    allowedDirA = path.join(rootTmp, "allowed");
    allowedDirB = path.join(rootTmp, "assets");
    siblingPrefixDir = path.join(rootTmp, "allowed-evil");
    outsideDir = path.join(rootTmp, "outside");

    fs.mkdirSync(allowedDirA, { recursive: true });
    fs.mkdirSync(allowedDirB, { recursive: true });
    fs.mkdirSync(siblingPrefixDir, { recursive: true });
    fs.mkdirSync(outsideDir, { recursive: true });

    fs.writeFileSync(path.join(allowedDirA, "clip.mp4"), "ok", "utf-8");
    fs.writeFileSync(path.join(allowedDirB, "lut.cube"), "ok", "utf-8");
    fs.writeFileSync(path.join(siblingPrefixDir, "secret.txt"), "nope", "utf-8");
    fs.writeFileSync(path.join(outsideDir, "secret.txt"), "nope", "utf-8");

    delete process.env.AE_BRIDGE_ALLOWED_DIRS;
  });

  afterEach(() => {
    if (originalAllowedDirs !== undefined) {
      process.env.AE_BRIDGE_ALLOWED_DIRS = originalAllowedDirs;
    } else {
      delete process.env.AE_BRIDGE_ALLOWED_DIRS;
    }

    try {
      fs.rmSync(rootTmp, { recursive: true, force: true });
    } catch {}
  });

  describe("validateAllowedPath", () => {
    it("allows any resolved path when AE_BRIDGE_ALLOWED_DIRS is unset or empty", () => {
      const target = path.join(outsideDir, "secret.txt");
      expect(validateAllowedPath(target, undefined)).toBe(fs.realpathSync(target));
      expect(validateAllowedPath(target, "")).toBe(fs.realpathSync(target));
      expect(validateAllowedPath(target, "   ")).toBe(fs.realpathSync(target));
    });

    it("allows existing and non-existent nested paths inside configured allowed roots", () => {
      const envVal = [allowedDirA, allowedDirB].join(path.delimiter);

      const existing = path.join(allowedDirA, "clip.mp4");
      expect(validateAllowedPath(existing, envVal)).toBe(fs.realpathSync(existing));

      const existingB = path.join(allowedDirB, "lut.cube");
      expect(validateAllowedPath(existingB, envVal)).toBe(fs.realpathSync(existingB));

      // Non-existent nested output path inside allowedDirA
      const newOutput = path.join(allowedDirA, "renders", "v1", "final.mp4");
      const resolved = validateAllowedPath(newOutput, envVal);
      expect(resolved).toBe(path.join(fs.realpathSync(allowedDirA), "renders", "v1", "final.mp4"));

      // The allowed root directory itself is allowed
      expect(validateAllowedPath(allowedDirA, envVal)).toBe(fs.realpathSync(allowedDirA));
    });

    it("reads process.env.AE_BRIDGE_ALLOWED_DIRS when allowedDirsEnv argument is omitted", () => {
      process.env.AE_BRIDGE_ALLOWED_DIRS = allowedDirA;

      expect(validateAllowedPath(path.join(allowedDirA, "clip.mp4"))).toBe(
        fs.realpathSync(path.join(allowedDirA, "clip.mp4"))
      );
      expect(() => validateAllowedPath(path.join(outsideDir, "secret.txt"))).toThrow(
        /outside AE_BRIDGE_ALLOWED_DIRS/i
      );
    });

    it("blocks '..' path traversal escaping allowed directories", () => {
      const traversal = path.join(allowedDirA, "..", "outside", "secret.txt");
      expect(() => validateAllowedPath(traversal, allowedDirA)).toThrow(
        /outside AE_BRIDGE_ALLOWED_DIRS/i
      );

      const nestedTraversal = path.join(allowedDirA, "sub", "..", "..", "outside", "new.aep");
      expect(() => validateAllowedPath(nestedTraversal, allowedDirA)).toThrow(
        /outside AE_BRIDGE_ALLOWED_DIRS/i
      );
    });

    it("blocks sibling directory prefix collisions (e.g. 'allowed-evil' vs 'allowed')", () => {
      const prefixAttack = path.join(siblingPrefixDir, "secret.txt");
      expect(() => validateAllowedPath(prefixAttack, allowedDirA)).toThrow(
        /outside AE_BRIDGE_ALLOWED_DIRS/i
      );
    });

    it("resolves symlinks/junctions and blocks symlink escapes for existing and new files", () => {
      const linkPath = path.join(allowedDirA, "escape-link");
      const linkType = process.platform === "win32" ? "junction" : "dir";
      fs.symlinkSync(outsideDir, linkPath, linkType);

      // Existing file accessed through symlink pointing outside allowedDirA
      expect(() => validateAllowedPath(path.join(linkPath, "secret.txt"), allowedDirA)).toThrow(
        /outside AE_BRIDGE_ALLOWED_DIRS/i
      );

      // Non-existent write target through symlink pointing outside allowedDirA
      expect(() =>
        validateAllowedPath(path.join(linkPath, "subdir", "malicious.aep"), allowedDirA)
      ).toThrow(/outside AE_BRIDGE_ALLOWED_DIRS/i);
    });

    it("rejects empty paths, NUL bytes, and malformed non-empty delimiter-only config", () => {
      expect(() => validateAllowedPath("", allowedDirA)).toThrow(/non-empty/i);
      expect(() => validateAllowedPath("   ", allowedDirA)).toThrow(/non-empty/i);
      expect(() => validateAllowedPath(path.join(allowedDirA, "bad\0name.txt"), allowedDirA)).toThrow(
        /NUL/i
      );

      const onlyDelims = `${path.delimiter}${path.delimiter}`;
      expect(() => validateAllowedPath(path.join(allowedDirA, "clip.mp4"), onlyDelims)).toThrow(
        /Invalid AE_BRIDGE_ALLOWED_DIRS/i
      );
    });
  });

  describe("requireDestructiveConfirm", () => {
    it("throws when confirm is false or undefined and passes when strictly true", () => {
      expect(() => requireDestructiveConfirm(undefined, "ae_remove_mask")).toThrow(
        /ae_remove_mask.*confirm=true/i
      );
      expect(() => requireDestructiveConfirm(false, "ae_close_project", "discard unsaved changes")).toThrow(
        /ae_close_project.*discard unsaved changes.*confirm=true/i
      );
      expect(() => requireDestructiveConfirm(true, "ae_remove_mask")).not.toThrow();
    });
  });

  describe("formatUnsupportedVersionError", () => {
    it("formats feature, current version, and required minimum version clearly", () => {
      const msg = formatUnsupportedVersionError("setTrackMatte", "22.6", "23.0");
      expect(msg).toContain("setTrackMatte");
      expect(msg).toContain("22.6");
      expect(msg).toContain("23.0");
    });
  });

  describe("undoGroupName", () => {
    it("returns standardized 'AE Bridge: <toolName>' undo group label", () => {
      expect(undoGroupName("ae_add_mask")).toBe("AE Bridge: ae_add_mask");
      expect(undoGroupName("ae_set_track_matte")).toBe("AE Bridge: ae_set_track_matte");
    });
  });
});

import fs from "fs";
import path from "path";

/**
 * Resolves a path to its canonical real path, resolving symlinks on the target
 * or on its deepest existing ancestor when the target does not yet exist on disk.
 * This prevents symlink-based traversal escapes for both read and write targets.
 */
export function resolveCanonicalPath(targetPath: string): string {
  const absolute = path.resolve(targetPath);

  try {
    return fs.realpathSync(absolute);
  } catch {
    // Walk up until we find the deepest existing ancestor so symlinks in parent dirs are still resolved.
    const trailingSegments: string[] = [];
    let current = absolute;

    while (true) {
      const parent = path.dirname(current);
      if (parent === current) {
        // Reached filesystem root without finding an existing path
        return absolute;
      }
      trailingSegments.unshift(path.basename(current));
      current = parent;

      try {
        const realAncestor = fs.realpathSync(current);
        return path.join(realAncestor, ...trailingSegments);
      } catch {
        // Continue walking upward
      }
    }
  }
}

/**
 * Parses an allowed-directories list from AE_BRIDGE_ALLOWED_DIRS (delimited by path.delimiter)
 * or an explicit string array.
 * Returns null when unrestricted (unset or empty/whitespace-only).
 * Throws if a non-empty config string yields zero valid directory entries (fail closed).
 */
export function parseAllowedDirs(allowedDirsEnv?: string | string[]): string[] | null {
  if (allowedDirsEnv === undefined) {
    return null;
  }

  if (Array.isArray(allowedDirsEnv)) {
    const cleaned = allowedDirsEnv.map((d) => d.trim()).filter(Boolean);
    if (cleaned.length === 0) return null;
    return cleaned.map((d) => resolveCanonicalPath(d));
  }

  const trimmed = allowedDirsEnv.trim();
  if (trimmed.length === 0) {
    return null;
  }

  const parts = trimmed
    .split(path.delimiter)
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length === 0) {
    throw new Error(
      "Invalid AE_BRIDGE_ALLOWED_DIRS configuration: value is non-empty but contains no valid directory paths."
    );
  }

  return parts.map((d) => resolveCanonicalPath(d));
}

function isPathWithinRoot(canonicalTarget: string, canonicalRoot: string): boolean {
  const isWin = process.platform === "win32";
  const targetForCmp = isWin ? canonicalTarget.toLowerCase() : canonicalTarget;
  const rootForCmp = isWin ? canonicalRoot.toLowerCase() : canonicalRoot;

  const rel = path.relative(rootForCmp, targetForCmp);
  if (rel === "") {
    return true;
  }
  if (rel === ".." || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) {
    return false;
  }
  return true;
}

/**
 * Validates and canonicalizes a file or directory path against AE_BRIDGE_ALLOWED_DIRS.
 *
 * - Rejects empty paths and NUL bytes.
 * - Resolves symlinks (including parent-directory symlinks for non-existent write targets).
 * - When `allowedDirsEnv` (defaulting to `process.env.AE_BRIDGE_ALLOWED_DIRS`) is set and non-empty,
 *   rejects any path that resolves outside the configured allowed root directories.
 * - Returns the canonical resolved path when permitted.
 */
export function validateAllowedPath(
  filePath: string,
  allowedDirsEnv: string | string[] | undefined = process.env.AE_BRIDGE_ALLOWED_DIRS
): string {
  if (typeof filePath !== "string" || filePath.trim().length === 0) {
    throw new Error("Invalid file path: path must be a non-empty string.");
  }

  if (filePath.includes("\0")) {
    throw new Error("Invalid file path: NUL bytes are not permitted.");
  }

  const canonicalTarget = resolveCanonicalPath(filePath);
  const allowedRoots = parseAllowedDirs(allowedDirsEnv);

  if (!allowedRoots) {
    return canonicalTarget;
  }

  for (const root of allowedRoots) {
    if (isPathWithinRoot(canonicalTarget, root)) {
      return canonicalTarget;
    }
  }

  throw new Error(
    `Path access denied: '${filePath}' (resolved to '${canonicalTarget}') is outside AE_BRIDGE_ALLOWED_DIRS.`
  );
}

/**
 * Guard helper for destructive tools: requires an explicit `confirm: true` boolean flag.
 * Throws an actionable error if `confirm` is not strictly `true`.
 */
export function requireDestructiveConfirm(
  confirm: boolean | undefined,
  toolName: string,
  actionDescription?: string
): void {
  if (confirm !== true) {
    const detail = actionDescription ? ` (${actionDescription})` : "";
    throw new Error(
      `Destructive action blocked for '${toolName}'${detail}: pass confirm=true to proceed.`
    );
  }
}

/**
 * Formats a clear, consistent error message when an After Effects runtime version
 * does not support a requested feature or scripting API.
 */
export function formatUnsupportedVersionError(
  feature: string,
  currentVersion: string,
  minVersion: string
): string {
  return `Unsupported After Effects version for ${feature}: detected After Effects ${currentVersion}, but ${minVersion} or newer is required.`;
}

/**
 * Returns the standardized After Effects undo group label for a tool call.
 */
export function undoGroupName(toolName: string): string {
  return `AE Bridge: ${toolName}`;
}

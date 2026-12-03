---
name: cleanup-project
description: Safely audit, repair, organize, proxy-manage, and prune an After Effects project with mandatory checkpoint backups, missing asset/font auditing, project-wide expression linting and auto-fix, bin organization, footage consolidation, destructive confirmation gates, and project reduction.
---

# Clean Up a Project Workflow

Use this workflow to turn a messy, broken, or bloated After Effects project into a clean, organized, error-free `.aep` without losing referenced assets, breaking expressions, or silently discarding unsaved work.

---

## Required Toolsets

Set `AE_BRIDGE_TOOLSETS` to include:

```
AE_BRIDGE_TOOLSETS=core,project,animation,qa
```

*(All four toolsets are included in `DEFAULT_TOOLSETS`. Always call `list_toolsets` first to confirm `core`, `project`, `animation`, and `qa` are enabled.)*

---

## Tools in Order

### 1. Pre-Flight Connectivity & Mandatory Safety Backup
**Never** run destructive cleanup (`removeUnused`, `reduce_project`, `close_project`) without a checkpoint backup first:
- `ae_bridge_status` `{}` — confirm `connected: true` and record AE version (AE 24.0+ needed for font audit inside `ae_audit_missing_assets`).
- `list_toolsets` `{}` — verify `core`, `project`, `animation`, and `qa` are active.
- `ae_project_status` `{}` — inspect current `.aep` file path, `dirty` unsaved-changes flag, and comp/footage/folder counts.
- `ae_checkpoint` `{ "label": "pre_cleanup_backup" }` — creates a timestamped `.aep` copy in `<project>_checkpoints/` while keeping the working project active. *(Verify via `ae_list_checkpoints` `{}` if desired; recover anytime with `ae_restore_checkpoint`.)*

### 2. Audit Missing Footage, Missing Fonts & Broken Expressions
Gather a complete diagnostic picture before changing anything:
- `ae_audit_missing_assets` `{ "includeUsedIn": true }`
  - Lists every missing footage item (`footageMissing`, `missingFootagePath`, `usedIn` comps) and—on AE 24.0+—missing/substituted fonts (`missingOrSubstitutedFonts`). On AE < 24.0, cleanly returns `fontsCheckSupported: false`.
- `ae_lint_expressions` `{ "scope": "project", "includeDisabled": true }`
  - Read-only recursive scan of **all** compositions in the project (opens zero undo groups). Reports `errorCount`, exact `propertyPath`, `matchName`, `expressionError`, and `expressionSnippet`—including expressions AE auto-disabled due to errors.

### 3. Repair Broken Footage Links & Broken Expressions
Fix broken references **before** pruning unused items so valid assets are not mistaken for garbage:
- **Relink missing footage**: `ae_replace_footage`
  - Key params: `itemId`, `newPath` (validated against `AE_BRIDGE_ALLOWED_DIRS` when configured), optional `sequence: true` and `forceAlphabetical: true` for numbered image sequences.
- **Attach, toggle, or clear heavy media proxies**: `ae_set_proxy`
  - Key params: `action` (`"set"`, `"toggle"`, or `"clear"`), `itemId` or `itemName`, `proxyPath` (for `action: "set"`, validated against `AE_BRIDGE_ALLOWED_DIRS`), `sequence`/`forceAlphabetical`, `useProxy` (boolean, required for `action: "toggle"`).
  - Clear stale/broken proxies (`action: "clear"`) before handoff or archival.
- **Batch-repair renamed layer/comp expression references**: `ae_autofix_expressions`
  - Key params: `oldText`, `newText`, `scanErrors: true` (returns `errorsBefore`, `fixedCount`, `remainingErrorCount`, `remainingErrors`).
  - For any remaining syntax/logic errors, fix individually with `ae_set_expression` (or toggle `enabled: false` to temporarily disable without erasing code).

### 4. Organize Bins, Naming & Label Colors
Establish a clean project panel hierarchy:
- **Standard top-level bins**: `ae_organize_project` `{}` — sorts items into standard `Comps`, `Precomps`, `Footage`, `Audio`, `Images`, and `Solids` folders.
- **Custom bin structure, moves, renames & color labels**: `ae_manage_project_item`
  - `action: "createFolder"`: `{ action: "createFolder", name: "01_Master_Comps", label: 9, parentFolderName?: "..." }`
  - `action: "move"`: `{ action: "move", itemId (or itemName), parentFolderName (or parentFolderId or toRoot: true), createParentIfMissing?: true }`
  - `action: "rename"`: `{ action: "rename", itemId (or itemName), name: "Master_16x9_v03" }`
  - `action: "setLabel"`: `{ action: "setLabel", itemId (or itemName), label: 0..16 }` (0 = None, 1–16 = AE label colors).

### 5. Consolidate Duplicates & Remove Unused Footage (Destructive Gate)
Run non-destructive consolidation first, then guarded unused-footage removal:
1. **Non-destructive consolidation** (merges duplicate footage entries pointing to the same file on disk):
   - `ae_cleanup_project` `{ "action": "consolidate" }` *(safe without `confirm`)*.
2. **Destructive removal of unused footage** (confirm with user or verify against project needs first):
   - `ae_cleanup_project` `{ "action": "removeUnused", "confirm": true }` — **destructive gate**: requires **`confirm: true`** (or `{ "action": "all", "confirm": true }` to consolidate + remove unused in one call).

### 6. Optional: Reduce Project to Deliverable Comps Only (Destructive)
Only when the user explicitly wants to strip all scratch comps, unused precomps, and unreferenced assets:
- Confirm exact deliverable comp IDs/names via `ae_list_comps` `{}`.
- Create a second milestone checkpoint (`ae_checkpoint` `{ "label": "pre_reduce" }`) if significant edits happened since step 1.
- Call `ae_reduce_project` `{ "keepComps": [{ "compName": "Master_16x9" }, { "compName": "Master_9x16" }] }` — **destructive**: permanently removes every comp and footage item not referenced by `keepComps`.

### 7. Final Verification & Save
- Re-run `ae_audit_missing_assets` `{ "includeUsedIn": true }` — confirm zero missing footage (and zero missing fonts on AE 24.0+).
- Re-run `ae_lint_expressions` `{ "scope": "project" }` — confirm `errorCount: 0`.
- `ae_project_status` `{}` — confirm clean item counts and structure.
- `ae_save_project` `{}` (or pass an explicit `path` for Save As a clean versioned `.aep`, e.g. `Project_CLEAN.aep`).
- *(If closing afterward: `ae_close_project` `{ "saveMode": "save" }`; note `saveMode: "dontSave"` is destructive and requires **`confirm: true`**.)*

---

## Checks to Run

| Stage | Tool | What to Verify |
|---|---|---|
| **Pre-flight** | `ae_bridge_status`, `list_toolsets`, `ae_project_status`, `ae_checkpoint` | Bridge live, required toolsets enabled, backup checkpoint written on disk before any mutation. |
| **Mid-workflow** | `ae_audit_missing_assets`, `ae_lint_expressions` | Full inventory of missing footage/fonts and broken/disabled expressions captured before relinking or pruning. |
| **Final QA** | `ae_audit_missing_assets`, `ae_lint_expressions`, `ae_project_status`, `ae_qa_check` | Zero missing assets, zero broken expressions, clean folder organization, final `.aep` saved with `dirty: false`. |

---

## Common Failure Modes & Recovery

1. **Native "Collect Files…" Cannot Be Automated (Non-Scriptable AE Limitation)**:
   - *Cause*: Per `docs/LIMITATIONS.md` §6, Adobe After Effects does **not** expose `app.project.collectFiles()` in ExtendScript. Never claim to have run native Collect Files or fake it with a naive file copy.
   - *Recovery*: Complete `ae_cleanup_project`, `ae_reduce_project`, and `ae_save_project`, then instruct the user to run **File → Dependencies → Collect Files…** manually in After Effects to package footage and generate AE's collect report.
2. **Missing `confirm: true` on Destructive Cleanup Tools**:
   - *Cause*: `ae_cleanup_project` (`action: "removeUnused"` or `"all"`) and `ae_close_project` (`saveMode: "dontSave"`) enforce `requireDestructiveConfirm` and fail unless `confirm: true` is explicitly passed.
   - *Recovery*: Verify a checkpoint exists (`ae_list_checkpoints`), confirm scope with the user, and re-invoke with `confirm: true`.
3. **Accidental Over-Pruning After `ae_reduce_project` or `removeUnused`**:
   - *Cause*: Referenced assets inside an unselected comp or expression-referenced footage not placed as a layer were removed.
   - *Recovery*: Immediately restore the pre-cleanup backup via `ae_restore_checkpoint` `{ "file": "<timestamp>_pre_cleanup_backup.aep", "force": true }`.
4. **Font Audit Unavailable on AE < 24.0**:
   - *Cause*: `app.fonts.missingOrSubstitutedFonts` requires AE 24.0+; on older AE versions `ae_audit_missing_assets` returns `fontsCheckSupported: false`.
   - *Recovery*: Report clearly to the user that footage checks succeeded while automated font auditing requires AE 24.0+ (check AE's Font Sync / Project warnings manually).
5. **Circular Folder Move Rejected by `ae_manage_project_item`**:
   - *Cause*: Attempting to move a folder into itself or one of its descendant folders.
   - *Recovery*: Inspect folder hierarchy first and move to project root (`toRoot: true`) or a non-descendant parent folder.
6. **`AE_BRIDGE_ALLOWED_DIRS` Path Rejection on Relink/Proxy/Save**:
   - *Cause*: `ae_replace_footage`, `ae_set_proxy`, or `ae_close_project` (`savePath`) received a path outside `AE_BRIDGE_ALLOWED_DIRS` or with path traversal (`..`).
   - *Recovery*: Verify allowed roots with the user and supply canonical paths within `AE_BRIDGE_ALLOWED_DIRS`.
7. **Untitled Dirty Project on `ae_close_project(saveMode: "save")`**:
   - *Cause*: Closing an unsaved untitled project without `savePath` would trigger an interactive Save modal in AE that blocks the WebSocket bridge; `ae_close_project` rejects this early.
   - *Recovery*: Call `ae_save_project` with an explicit `.aep` path (or pass `savePath` to `ae_close_project`) before closing.

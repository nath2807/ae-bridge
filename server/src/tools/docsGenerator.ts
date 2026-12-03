import { getToolCatalog, type ToolCatalogEntry } from "./registry.js";
import {
  DEFAULT_TOOLSETS,
  TOOLSET_DEFINITIONS,
  TOOLSET_NAMES,
  type ToolsetName
} from "./toolsets.js";

function escapePipe(text: unknown): string {
  return String(text ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

function headingAnchor(toolset: ToolsetName): string {
  return `toolset-${toolset.toLowerCase()}`;
}

export function formatToolClassification(entry: Pick<ToolCatalogEntry, "readOnly" | "destructive">): string {
  if (entry.readOnly) return "Read-Only";
  if (entry.destructive) return "Mutating (Destructive)";
  return "Mutating";
}

/**
 * Renders the complete docs/tools.md reference directly from the central tool registry,
 * grouped by canonical toolset with per-tool read-only / mutating / destructive metadata
 * and parameter schemas.
 */
export function renderToolsMarkdown(): string {
  const catalog = getToolCatalog();

  const grouped = new Map<ToolsetName, ToolCatalogEntry[]>();
  for (const name of TOOLSET_NAMES) {
    grouped.set(name, []);
  }
  for (const entry of catalog) {
    const bucket = grouped.get(entry.toolset);
    if (bucket) {
      bucket.push(entry);
    }
  }

  const readOnlyCount = catalog.filter((t) => t.readOnly).length;
  const destructiveCount = catalog.filter((t) => t.destructive).length;
  const mutatingNonDestructiveCount = catalog.length - readOnlyCount - destructiveCount;

  const lines: string[] = [];

  lines.push("# AE Bridge Tools Reference");
  lines.push("");
  lines.push(
    "> Auto-generated directly from the `ae-bridge` tool registry (`server/src/tools/registry.ts` + `server/src/tools/toolsets.ts`)."
  );
  lines.push(
    "> Do not edit manually — run `npm --prefix server run docs:tools` (or `npm --prefix server run docs`) to regenerate."
  );
  lines.push("");
  lines.push(
    `Complete reference for all **${catalog.length} MCP tools** organized across **${TOOLSET_NAMES.length} domain toolsets**:`
  );
  lines.push(`- **Read-Only**: ${readOnlyCount} tools`);
  lines.push(`- **Mutating**: ${mutatingNonDestructiveCount} tools`);
  lines.push(`- **Mutating (Destructive)**: ${destructiveCount} tools`);
  lines.push("");

  lines.push("## Toolset Selection (`AE_BRIDGE_TOOLSETS`)");
  lines.push("");
  lines.push(
    "Control which toolsets are exposed to MCP clients via the `AE_BRIDGE_TOOLSETS` environment variable:"
  );
  lines.push("");
  lines.push(
    `- **Default (unset)**: Enables the core toolset selection (\`${DEFAULT_TOOLSETS.join(", ")}\`).`
  );
  lines.push("- **Custom subset**: Comma-separated list of toolset names, e.g. `AE_BRIDGE_TOOLSETS=core,project,layers,text,shapes,qa`.");
  lines.push("- **All tools**: `AE_BRIDGE_TOOLSETS=all` enables every toolset.");
  lines.push(
    "- **Always enabled**: `list_toolsets` is always available regardless of active toolsets or legacy profile."
  );
  lines.push(
    "- **Legacy compatibility**: If `AE_BRIDGE_TOOLSETS` is unset and `AE_BRIDGE_PROFILE` (`minimal`, `standard`, `blender`, `full`) is set, `AE_BRIDGE_PROFILE` is honored. When both are set, `AE_BRIDGE_TOOLSETS` takes precedence."
  );
  lines.push("");

  lines.push("## Toolset Overview");
  lines.push("");
  lines.push("| Toolset | Default | Tools | Read-Only | Mutating | Destructive | Description |");
  lines.push("|---|:---:|---:|---:|---:|---:|---|");

  for (const tsName of TOOLSET_NAMES) {
    const def = TOOLSET_DEFINITIONS[tsName];
    const tools = grouped.get(tsName) ?? [];
    const ro = tools.filter((t) => t.readOnly).length;
    const dest = tools.filter((t) => t.destructive).length;
    const mut = tools.length - ro - dest;
    const anchor = headingAnchor(tsName);
    const defaultLabel = def.defaultEnabled ? "Yes" : "Opt-in";

    lines.push(
      `| [\`${tsName}\`](#${anchor}) | ${defaultLabel} | ${tools.length} | ${ro} | ${mut} | ${dest} | ${escapePipe(def.description)} |`
    );
  }

  lines.push("");
  lines.push("---");
  lines.push("");

  for (const tsName of TOOLSET_NAMES) {
    const def = TOOLSET_DEFINITIONS[tsName];
    const tools = grouped.get(tsName) ?? [];

    lines.push(`## Toolset: \`${tsName}\``);
    lines.push("");
    lines.push(`**${def.title}** — ${def.description}`);
    lines.push("");
    lines.push(
      `**Default Enabled**: ${def.defaultEnabled ? "Yes" : "No (opt-in via `AE_BRIDGE_TOOLSETS`)"} · **Tools**: ${tools.length}`
    );
    lines.push("");

    lines.push("| Tool | Classification | Description |");
    lines.push("|---|---|---|");
    for (const tool of tools) {
      const cls = formatToolClassification(tool);
      lines.push(`| [\`${tool.name}\`](#${tool.name.toLowerCase()}) | ${cls} | ${escapePipe(tool.description)} |`);
    }
    lines.push("");

    for (const tool of tools) {
      const cls = formatToolClassification(tool);
      lines.push(`### \`${tool.name}\``);
      lines.push("");
      lines.push(
        `**Toolset**: \`${tool.toolset}\` · **Classification**: ${cls} · **Category**: ${tool.category}`
      );
      lines.push("");
      lines.push(tool.description);
      lines.push("");

      if (tool.params.length === 0) {
        lines.push("*No parameters required.*");
        lines.push("");
      } else {
        lines.push("| Parameter | Type | Required | Description | Default |");
        lines.push("|---|---|---|---|---|");
        for (const p of tool.params) {
          const reqStr = p.required ? "**Yes**" : "No";
          const defStr = p.default !== undefined ? `\`${escapePipe(p.default)}\`` : "-";
          const cleanDesc = escapePipe(p.description);
          lines.push(`| \`${p.name}\` | \`${escapePipe(p.type)}\` | ${reqStr} | ${cleanDesc} | ${defStr} |`);
        }
        lines.push("");
      }
    }

    lines.push("---");
    lines.push("");
  }

  return `${lines.join("\n").trimEnd()}\n`;
}

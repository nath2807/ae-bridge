import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");

const EXISTING_SKILLS = ["ae-bridge", "blender-bridge"] as const;

const PHASE3_WORKFLOW_SKILLS = [
  "social-reframe",
  "lower-third",
  "kinetic-text",
  "cleanup-project",
  "render-deliverables"
] as const;

const REQUIRED_TOOLS_BY_SKILL: Record<(typeof PHASE3_WORKFLOW_SKILLS)[number], string[]> = {
  "social-reframe": [
    "ae_bridge_status",
    "list_toolsets",
    "ae_get_comp",
    "ae_create_format_variant",
    "ae_create_all_social_variants",
    "ae_set_track_matte",
    "ae_add_mask",
    "ae_fit_layer",
    "ae_update_text",
    "ae_qa_check",
    "ae_contact_sheet",
    "ae_compare_frames",
    "ae_render_job_start"
  ],
  "lower-third": [
    "ae_bridge_status",
    "list_toolsets",
    "ae_list_styles",
    "ae_get_brand_kit",
    "ae_create_lower_third",
    "ae_add_shape_path",
    "ae_add_shape_operator",
    "ae_add_text",
    "ae_update_text",
    "ae_set_track_matte",
    "ae_apply_motion_curve",
    "ae_add_to_essential_graphics",
    "ae_export_mogrt",
    "ae_qa_check",
    "ae_preview_frame"
  ],
  "kinetic-text": [
    "ae_bridge_status",
    "list_toolsets",
    "ae_list_fonts",
    "ae_transcribe_audio",
    "ae_kinetic_captions",
    "ae_add_text",
    "ae_add_text_animator",
    "ae_style_text_range",
    "ae_set_text_path",
    "ae_apply_motion_curve",
    "ae_stagger",
    "ae_detect_beats",
    "ae_list_markers",
    "ae_duck_audio",
    "ae_finish_pass",
    "ae_qa_check",
    "ae_measure_comp",
    "ae_contact_sheet"
  ],
  "cleanup-project": [
    "ae_bridge_status",
    "list_toolsets",
    "ae_checkpoint",
    "ae_project_status",
    "ae_audit_missing_assets",
    "ae_lint_expressions",
    "ae_autofix_expressions",
    "ae_manage_project_item",
    "ae_organize_project",
    "ae_set_proxy",
    "ae_replace_footage",
    "ae_cleanup_project",
    "ae_reduce_project",
    "ae_save_project"
  ],
  "render-deliverables": [
    "ae_bridge_status",
    "list_toolsets",
    "ae_get_project_color_settings",
    "ae_qa_check",
    "ae_lint_expressions",
    "ae_measure_comp",
    "ae_set_quality_mode",
    "ae_list_output_templates",
    "ae_list_render_queue",
    "ae_manage_render_queue",
    "ae_render_job_start",
    "ae_render_job_status",
    "ae_batch_render",
    "ae_export_gif",
    "ae_export_mogrt"
  ]
};

function parseFrontmatter(content: string): { name?: string; description?: string; body: string } {
  const normalized = content.replace(/\r\n/g, "\n");
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) {
    return { body: normalized };
  }
  const rawYaml = match[1];
  const body = match[2];
  const result: { name?: string; description?: string; body: string } = { body };

  for (const line of rawYaml.split("\n")) {
    const kv = line.match(/^([a-zA-Z0-9_-]+):\s*(.+)$/);
    if (kv) {
      const key = kv[1];
      const val = kv[2].trim().replace(/^["']|["']$/g, "");
      if (key === "name") result.name = val;
      if (key === "description") result.description = val;
    }
  }
  return result;
}

describe("Phase 3 Agent Workflow Skills & plugin.json registration", () => {
  const pluginJsonPath = path.join(REPO_ROOT, "plugin.json");

  it("parses plugin.json cleanly and registers all existing + Phase 3 skills", () => {
    expect(fs.existsSync(pluginJsonPath), "plugin.json must exist").toBe(true);
    const parsed = JSON.parse(fs.readFileSync(pluginJsonPath, "utf-8"));

    expect(Array.isArray(parsed.skills)).toBe(true);

    for (const existing of EXISTING_SKILLS) {
      expect(parsed.skills).toContain(`skills/${existing}`);
    }
    for (const wfSkill of PHASE3_WORKFLOW_SKILLS) {
      expect(parsed.skills).toContain(`skills/${wfSkill}`);
    }

    // No duplicate skill registrations
    expect(new Set(parsed.skills).size).toBe(parsed.skills.length);
  });

  it("every skill listed in plugin.json exists in both skills/<name>/SKILL.md and .agents/skills/<name>/SKILL.md with identical content", () => {
    const parsed = JSON.parse(fs.readFileSync(pluginJsonPath, "utf-8")) as { skills: string[] };

    for (const skillEntry of parsed.skills) {
      expect(skillEntry.startsWith("skills/"), `Skill entry '${skillEntry}' must start with 'skills/'`).toBe(true);
      const skillName = skillEntry.slice("skills/".length);
      expect(skillName.length).toBeGreaterThan(0);

      const primaryPath = path.join(REPO_ROOT, "skills", skillName, "SKILL.md");
      const mirrorPath = path.join(REPO_ROOT, ".agents", "skills", skillName, "SKILL.md");

      expect(fs.existsSync(primaryPath), `Missing ${primaryPath}`).toBe(true);
      expect(fs.existsSync(mirrorPath), `Missing ${mirrorPath}`).toBe(true);

      const primaryContent = fs.readFileSync(primaryPath, "utf-8");
      const mirrorContent = fs.readFileSync(mirrorPath, "utf-8");
      expect(mirrorContent, `Mirror mismatch for skill '${skillName}'`).toBe(primaryContent);
    }
  });

  for (const skillName of PHASE3_WORKFLOW_SKILLS) {
    describe(`Workflow skill: ${skillName}`, () => {
      const skillPath = path.join(REPO_ROOT, "skills", skillName, "SKILL.md");

      it("has valid YAML frontmatter matching the skill directory name", () => {
        const content = fs.readFileSync(skillPath, "utf-8");
        const fm = parseFrontmatter(content);

        expect(fm.name).toBe(skillName);
        expect(typeof fm.description).toBe("string");
        expect(fm.description!.length).toBeGreaterThan(30);
      });

      it("documents AE_BRIDGE_TOOLSETS and required workflow sections", () => {
        const content = fs.readFileSync(skillPath, "utf-8");

        expect(content).toContain("AE_BRIDGE_TOOLSETS");
        expect(content).toMatch(/^##\s+Tools in Order\b/m);
        expect(content).toMatch(/^##\s+Checks to Run\b/m);
        expect(content).toMatch(/^##\s+Common Failure Modes\b/m);
      });

      it("cites every expected verified tool name for the workflow", () => {
        const content = fs.readFileSync(skillPath, "utf-8");

        for (const toolName of REQUIRED_TOOLS_BY_SKILL[skillName]) {
          expect(content, `${skillName}/SKILL.md should document '${toolName}'`).toContain(toolName);
        }
      });
    });
  }

  it("explicitly documents destructive confirm: true gates and AE_BRIDGE_ALLOWED_DIRS rules where applicable", () => {
    const cleanupContent = fs.readFileSync(
      path.join(REPO_ROOT, "skills", "cleanup-project", "SKILL.md"),
      "utf-8"
    );
    expect(cleanupContent).toContain("confirm: true");
    expect(cleanupContent).toContain("Collect Files");

    const renderContent = fs.readFileSync(
      path.join(REPO_ROOT, "skills", "render-deliverables", "SKILL.md"),
      "utf-8"
    );
    expect(renderContent).toContain("confirm: true");
    expect(renderContent).toContain("AE_BRIDGE_ALLOWED_DIRS");

    const kineticContent = fs.readFileSync(
      path.join(REPO_ROOT, "skills", "kinetic-text", "SKILL.md"),
      "utf-8"
    );
    expect(kineticContent).toContain("DEFAULT_TOOLSETS");
    expect(kineticContent).toContain("confirm: true");
  });
});

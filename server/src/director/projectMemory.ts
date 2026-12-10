/**
 * Persistent Director Project Memory (v3.0.0).
 *
 * Stores project state at `~/.ae-bridge/projects/<projectId>/project.json` so a
 * later session can resume conversationally ("make it 15s shorter", "swap opener to indieMinimal")
 * without re-analyzing footage or losing design/editorial decisions.
 */

import crypto from "crypto";
import fs from "fs";
import path from "path";
import { getAeBridgeHome } from "../utils/paths.js";
import type { AspectPreset } from "../design/rules.js";
import type { EditStrategyName } from "../edit/cutPlan.js";

export interface DeliverableSpec {
  aspect: AspectPreset;
  duration?: number;
  platform?: string;
  compName?: string;
}

export interface DeliverableMemoryRecord {
  aspect: AspectPreset;
  platform?: string;
  compName: string;
  planId: string;
  planVersion: number;
  duration: number;
  editScore: number;
  editPassed: boolean;
  designScore: number;
  designPassed: boolean;
  openerTemplateId: string;
  assembledInAe: boolean;
}

export interface DirectorRevisionEntry {
  revisionNumber: number;
  timestamp: string;
  notes?: string;
  changes: Record<string, unknown>;
}

export interface DirectorProjectMemory {
  projectId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  brief: string;
  style: EditStrategyName;
  openerTemplate: string;
  titleText: string;
  subtitleText?: string;
  assets: {
    folder?: string;
    musicFile?: string;
    voFile?: string;
    aRollFile?: string;
    shotCount: number;
    shotIds: string[];
  };
  deliverables: DeliverableMemoryRecord[];
  planIdsByAspect: Record<string, string>;
  approvalHistory: Array<{ timestamp: string; kind: string; id: string; status: string }>;
  revisionHistory: DirectorRevisionEntry[];
}

export function getProjectsRootDir(): string {
  const dir = path.join(getAeBridgeHome(), "projects");
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export function sanitizeProjectId(id: string): string {
  const clean = id.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 64);
  return clean.length > 0 ? clean : `proj_${crypto.randomBytes(4).toString("hex")}`;
}

export function generateProjectId(name?: string): string {
  const slug = (name || "project")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 24);
  const rand = crypto.randomBytes(3).toString("hex");
  return `${slug || "proj"}_${rand}`;
}

export function getProjectMemoryPath(projectId: string): string {
  const safeId = sanitizeProjectId(projectId);
  const dir = path.join(getProjectsRootDir(), safeId);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return path.join(dir, "project.json");
}

export function saveProjectMemory(memory: DirectorProjectMemory): string {
  const filePath = getProjectMemoryPath(memory.projectId);
  const updated: DirectorProjectMemory = {
    ...memory,
    updatedAt: new Date().toISOString()
  };
  fs.writeFileSync(filePath, JSON.stringify(updated, null, 2), "utf-8");
  return filePath;
}

export function loadProjectMemory(projectId: string): DirectorProjectMemory | null {
  const safeId = sanitizeProjectId(projectId);
  const filePath = path.join(getProjectsRootDir(), safeId, "project.json");
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf-8")) as DirectorProjectMemory;
  } catch {
    return null;
  }
}

export function listProjectMemories(): Array<{
  projectId: string;
  name: string;
  style: EditStrategyName;
  openerTemplate: string;
  updatedAt: string;
  deliverableCount: number;
  revisions: number;
}> {
  const root = getProjectsRootDir();
  if (!fs.existsSync(root)) return [];
  const entries = fs.readdirSync(root, { withFileTypes: true });
  const results: Array<{
    projectId: string;
    name: string;
    style: EditStrategyName;
    openerTemplate: string;
    updatedAt: string;
    deliverableCount: number;
    revisions: number;
  }> = [];

  for (const ent of entries) {
    if (!ent.isDirectory()) continue;
    const loaded = loadProjectMemory(ent.name);
    if (loaded) {
      results.push({
        projectId: loaded.projectId,
        name: loaded.name,
        style: loaded.style,
        openerTemplate: loaded.openerTemplate,
        updatedAt: loaded.updatedAt,
        deliverableCount: loaded.deliverables.length,
        revisions: loaded.revisionHistory.length
      });
    }
  }
  results.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return results;
}

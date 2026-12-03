import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { renderToolsMarkdown } from "../src/tools/docsGenerator.js";
import { getToolCatalog } from "../src/tools/registry.js";
import { TOOLSET_NAMES } from "../src/tools/toolsets.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");

export function writeToolsDoc(outPath: string = path.join(REPO_ROOT, "docs", "tools.md")): string {
  const markdown = renderToolsMarkdown();
  const dir = path.dirname(outPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(outPath, markdown, "utf-8");
  return outPath;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  const catalog = getToolCatalog();
  const outPath = writeToolsDoc();
  console.log(
    `Generated ${outPath} (${catalog.length} tools documented across ${TOOLSET_NAMES.length} toolsets).`
  );
}

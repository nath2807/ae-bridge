import { getToolCatalog } from "../src/tools/registry.js";
import { TOOLSET_NAMES } from "../src/tools/toolsets.js";
import { writeToolsDoc } from "./generate-tools-doc.js";

const catalog = getToolCatalog();
const outPath = writeToolsDoc();
console.log(
  `Generated ${outPath} (${catalog.length} tools documented across ${TOOLSET_NAMES.length} toolsets).`
);

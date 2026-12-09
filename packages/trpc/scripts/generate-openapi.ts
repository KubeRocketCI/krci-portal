import {
  buildOpenApiDocument,
  ROUTES_WITHOUT_PROCEDURE_FILE,
  type OpenApiFragment,
} from "../src/utils/openapi/index.js";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, dirname, relative, isAbsolute } from "node:path";

const fragmentUrl = new URL(`../api/${ROUTES_WITHOUT_PROCEDURE_FILE}`, import.meta.url);
const fragment = JSON.parse(readFileSync(fragmentUrl, "utf8")) as OpenApiFragment;
const doc = buildOpenApiDocument(fragment);

const rawPath = process.argv[2] || "dist/openapi.json";
const outPath = resolve(rawPath);
const cwd = process.cwd();
const relPath = relative(cwd, outPath);

if (relPath.startsWith("..") || isAbsolute(relPath)) {
  console.error(`Error: Output path must be within the project directory (${cwd})`);
  process.exit(1);
}

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, `${JSON.stringify(doc, null, 2)}\n`);
console.log(`OpenAPI spec written to ${outPath}`);

import fs from "node:fs";
import { fromMonorepoRoot } from "@/paths";

export interface CommittedDocument {
  info: { version: string };
  paths: Record<string, Record<string, unknown>>;
  components: { schemas: Record<string, { title?: string }> };
}

export function readCommittedDocument(): CommittedDocument {
  return JSON.parse(
    fs.readFileSync(
      fromMonorepoRoot("packages", "trpc", "api", "openapi.json"),
      "utf8"
    )
  );
}

import { compareNames, pipelineRunLabels, pipelineType, type PipelineRun } from "@my-project/shared";
import type { PipelineRunObject } from "../../schemas/pipelineRunObject.js";

const APPLICATIONS_PAYLOAD = "APPLICATIONS_PAYLOAD";

type Versions = PipelineRunObject["versions"];

export function autoDeployOf(run: PipelineRun): boolean {
  return Boolean(run.metadata.labels?.[pipelineRunLabels.cdStageDeploy]);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function versionsOf(run: PipelineRun): Versions {
  if (run.metadata.labels?.[pipelineRunLabels.pipelineType] !== pipelineType.deploy) return null;
  const payload = run.spec?.params?.find((param) => param.name === APPLICATIONS_PAYLOAD)?.value;
  if (typeof payload !== "string") return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(payload);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;

  const versions: NonNullable<Versions> = [];
  for (const [project, entry] of Object.entries(parsed)) {
    if (!isRecord(entry) || typeof entry.imageTag !== "string") return null;
    versions.push({
      project,
      version: entry.imageTag,
      customValues: typeof entry.customValues === "boolean" ? entry.customValues : null,
    });
  }
  return versions.sort((a, b) => compareNames(a.project, b.project));
}

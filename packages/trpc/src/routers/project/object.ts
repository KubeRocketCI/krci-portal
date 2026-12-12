import type { Codebase } from "@my-project/shared";
import type { ProjectObject } from "../../schemas/project.js";
import { httpUrlOf } from "../../utils/httpUrl/index.js";
import { portalPageUrl } from "../../utils/portalUrl/index.js";

const textOf = (value: string | null | undefined): string | null => value || null;

export function toProjectObject(codebase: Codebase, portalUrl: string): ProjectObject {
  const { metadata, spec, status } = codebase;
  const namespace = metadata.namespace ?? "";
  return {
    name: metadata.name,
    namespace,
    type: textOf(spec.type),
    language: textOf(spec.lang),
    buildTool: textOf(spec.buildTool),
    framework: textOf(spec.framework),
    gitServer: textOf(spec.gitServer),
    gitUrl: httpUrlOf(status?.gitWebUrl),
    defaultBranch: textOf(spec.defaultBranch),
    ciTool: textOf(spec.ciTool),
    versioningType: textOf(spec.versioning?.type),
    status: textOf(status?.status),
    message: textOf(status?.detailedMessage),
    available: status?.available === true,
    // The client route `PATH_PROJECT_DETAILS_FULL`.
    portalUrl: portalPageUrl(portalUrl, "projects", namespace, metadata.name),
  };
}

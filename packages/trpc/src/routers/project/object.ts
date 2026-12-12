import type { Codebase } from "@my-project/shared";
import { textOrNull } from "../../schemas/nullableText.js";
import type { ProjectObject } from "../../schemas/project.js";
import { httpUrlOf } from "../../utils/httpUrl/index.js";
import { projectPageUrl } from "../../utils/portalUrl/index.js";

export function toProjectObject(codebase: Codebase, portalUrl: string): ProjectObject {
  const { metadata, spec, status } = codebase;
  const namespace = metadata.namespace ?? "";
  return {
    name: metadata.name,
    namespace,
    type: textOrNull(spec.type),
    language: textOrNull(spec.lang),
    buildTool: textOrNull(spec.buildTool),
    framework: textOrNull(spec.framework),
    gitServer: textOrNull(spec.gitServer),
    gitUrl: httpUrlOf(status?.gitWebUrl),
    defaultBranch: textOrNull(spec.defaultBranch),
    ciTool: textOrNull(spec.ciTool),
    versioningType: textOrNull(spec.versioning?.type),
    status: textOrNull(status?.status),
    message: textOrNull(status?.detailedMessage),
    available: status?.available === true,
    portalUrl: projectPageUrl(portalUrl, namespace, metadata.name),
  };
}

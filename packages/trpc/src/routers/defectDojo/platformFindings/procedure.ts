import type { FindingsSummary, PlatformFindingsList, VulnerabilitiesSummaryRequest } from "@my-project/shared";
import { createDefectDojoClient, isDefectDojoConfigured } from "../../../clients/defectDojo/index.js";
import type { CustomSession } from "../../../context/types.js";
import { NO_PLATFORM_FACTS, loadPlatformFacts, type PlatformFacts } from "./facts.js";
import { readPlatformFindings, type PlatformListKind, type PlatformListRequest } from "./list.js";
import { readFindingsSummary, type SummaryOptions } from "./summary.js";

/** Only a Runtime scope needs the Stages of the installation: they name its clusters. */
function platformFactsOf(
  session: CustomSession,
  request: PlatformListRequest | VulnerabilitiesSummaryRequest,
  options?: { applications: boolean }
): Promise<PlatformFacts> {
  return request.level === "runtime"
    ? loadPlatformFacts(session, request.namespace, options)
    : Promise.resolve(NO_PLATFORM_FACTS);
}

export async function readPlatformList(
  session: CustomSession,
  request: PlatformListRequest,
  kind: PlatformListKind
): Promise<PlatformFindingsList> {
  if (!isDefectDojoConfigured(process.env)) {
    return { state: "notConfigured" };
  }

  const facts = await platformFactsOf(session, request, { applications: true });
  return readPlatformFindings(createDefectDojoClient(), facts, request, kind);
}

/** The counts of the scope of a platform list. It reads the Stages for the clusters of a Runtime scope, no Application. */
export async function readPlatformSummary(
  session: CustomSession,
  request: VulnerabilitiesSummaryRequest,
  kind: PlatformListKind,
  options?: SummaryOptions
): Promise<FindingsSummary> {
  if (!isDefectDojoConfigured(process.env)) {
    return { state: "notConfigured" };
  }

  const facts = await platformFactsOf(session, request);
  return readFindingsSummary(createDefectDojoClient(), facts, request, kind, options);
}

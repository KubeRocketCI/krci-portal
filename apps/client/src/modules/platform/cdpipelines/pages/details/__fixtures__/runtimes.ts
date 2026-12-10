import type { PipelineEnvironmentRuntime, SeverityCounts } from "@my-project/shared";
import { severityCounts } from "@/modules/platform/security/components/shared/__fixtures__/severityCounts";

/** The DefectDojo product of a namespace, as an answer links it. */
export const ASSET_URL = "https://defectdojo.example.test/asset/1";

export const LAST_UPLOAD = "2026-12-01T10:52:00Z";

/** An Environment with figures. `secrets` null: no exposed-secrets scan; `cut`: the secrets list was cut at its limit. */
export function dataRuntime(
  vulnerabilities: Partial<SeverityCounts>,
  secrets: Partial<SeverityCounts> | null = {},
  cut = false
): Extract<PipelineEnvironmentRuntime, { state: "data" }> {
  return {
    state: "data",
    url: ASSET_URL,
    vulnerabilities: severityCounts(vulnerabilities),
    secrets: severityCounts(secrets ?? {}),
    secretsScanned: secrets !== null,
    secretsTruncated: cut,
    lastUpload: LAST_UPLOAD,
  };
}

/** An Environment whose namespace has scans and no active finding. */
export function cleanRuntime(): Extract<PipelineEnvironmentRuntime, { state: "clean" }> {
  return { state: "clean", url: ASSET_URL, lastUpload: LAST_UPLOAD, secretsScanned: true };
}

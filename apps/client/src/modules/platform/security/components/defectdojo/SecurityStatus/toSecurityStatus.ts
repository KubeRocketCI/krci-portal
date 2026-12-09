import type { FindingsVerdict } from "@my-project/shared";
import type { SecurityStatusValue } from "./types";

/**
 * The value of the status element for one verdict of `findingsVerdict`: the vulnerabilities part gives `counts`
 * (`null` where a secrets part stands without a vulnerability report), the secrets part gives `secrets` (left out
 * where the level has no secrets kind, `null` where it has no scan) and `secretsTruncated`, and the date is the newest
 * upload of the verdict.
 */
export function toSecurityStatus(verdict: FindingsVerdict<unknown>): SecurityStatusValue {
  switch (verdict.state) {
    case "noScanData":
      return { state: "noScanData" };
    case "notRunning":
      return { state: "notRunning" };
    case "clean":
      return { state: "clean", lastUpload: verdict.lastUpload };
    case "data": {
      const { vulnerabilities, secrets } = verdict;
      return {
        state: "data",
        counts: vulnerabilities?.counts ?? null,
        ...(secrets === undefined ? {} : { secrets: secrets?.counts ?? null }),
        ...(secrets?.truncated ? { secretsTruncated: true } : {}),
        lastUpload: verdict.lastUpload,
      };
    }
  }
}

import { findingsVerdict, NO_FINDING_COUNTS, type SeverityCounts } from "@my-project/shared";
import { describe, expect, it } from "vitest";
import { toSecurityStatus } from "./toSecurityStatus";

const counts = (partial: Partial<SeverityCounts>): SeverityCounts => ({ ...NO_FINDING_COUNTS, ...partial });

describe("toSecurityStatus", () => {
  it("maps a target with findings to its two parts and the newest upload", () => {
    const verdict = findingsVerdict({
      vulnerabilities: [
        { name: "Semgrep JSON Report", counts: counts({ High: 2 }), lastUpload: "2026-11-30T08:00:00Z" },
      ],
      secrets: [{ name: "Gitleaks Scan", counts: counts({ Critical: 1 }), lastUpload: "2026-12-01T10:52:00Z" }],
    });

    expect(toSecurityStatus(verdict)).toEqual({
      state: "data",
      counts: counts({ High: 2 }),
      secrets: counts({ Critical: 1 }),
      lastUpload: "2026-12-01T10:52:00Z",
    });
  });

  it("gives counts null for a secrets part with no vulnerability report", () => {
    const verdict = findingsVerdict({
      vulnerabilities: [{ name: "app", counts: null }],
      secrets: [{ name: "app", counts: counts({ High: 1 }) }],
    });

    expect(toSecurityStatus(verdict)).toMatchObject({ state: "data", counts: null, secrets: counts({ High: 1 }) });
  });

  it("gives no secrets to a level without the kind, and secrets null to one without its scan", () => {
    const image = findingsVerdict({ vulnerabilities: [{ name: "Trivy Scan", counts: counts({ High: 2 }) }] });
    const code = findingsVerdict({ vulnerabilities: [{ name: "Semgrep", counts: counts({ High: 2 }) }], secrets: [] });

    expect(toSecurityStatus(image)).not.toHaveProperty("secrets");
    expect(toSecurityStatus(code)).toMatchObject({ state: "data", secrets: null });
  });

  it("carries a cut secrets list", () => {
    const verdict = findingsVerdict({
      vulnerabilities: [],
      secrets: [{ name: "app", counts: counts({ High: 500 }), truncated: true }],
    });

    expect(toSecurityStatus(verdict)).toMatchObject({ state: "data", secretsTruncated: true });
  });

  it("maps a clean target with its date, and the states without a figure", () => {
    expect(
      toSecurityStatus(
        findingsVerdict({
          vulnerabilities: [{ name: "Trivy Scan", counts: NO_FINDING_COUNTS, lastUpload: "2026-12-01T10:52:00Z" }],
        })
      )
    ).toEqual({ state: "clean", lastUpload: "2026-12-01T10:52:00Z" });
    expect(toSecurityStatus(findingsVerdict({ vulnerabilities: [] }))).toEqual({ state: "noScanData" });
    expect(
      toSecurityStatus(
        findingsVerdict({ vulnerabilities: [{ name: "app", counts: counts({ High: 1 }), running: false }] })
      )
    ).toEqual({ state: "notRunning" });
  });
});

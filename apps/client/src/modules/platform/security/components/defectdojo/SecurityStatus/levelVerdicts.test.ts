import type { SecurityLineLevels, SeverityCounts } from "@my-project/shared";
import { describe, expect, it } from "vitest";
import { severityCounts as counts } from "../../shared/__fixtures__/severityCounts";
import { levelVerdicts } from "./levelVerdicts";

type Scan = SecurityLineLevels["code"]["scans"][number];

function scan(scanner: string, image: string | null = null, found: Partial<SeverityCounts> = {}): Scan {
  const level = scanner === "Semgrep JSON Report" || scanner === "Gitleaks Scan" ? "code" : "image";
  return {
    ref: { level, branch: "main", scanner, image: level === "image" ? (image ?? "registry.example.test/app") : null },
    date: "2026-12-01T13:02:03Z",
    counts: counts(found),
  };
}

const levelsOf = (code: Scan[], image: Scan[]): { levels: SecurityLineLevels } => ({
  levels: { code: { scans: code }, image: { scans: image }, runtime: { environments: [] } },
});

describe("levelVerdicts", () => {
  it("captions Code and Image by the default branch, with no level word", () => {
    const { code, image } = levelVerdicts(levelsOf([scan("Semgrep JSON Report")], [scan("Trivy Scan")]));

    expect([code.covers, image.covers]).toEqual(["default branch", "most severe scan · default branch"]);
  });

  it("takes the Code vulnerabilities from the Semgrep scan and the Code secrets from the Gitleaks scan, never added", () => {
    const { code } = levelVerdicts(
      levelsOf([scan("Semgrep JSON Report", null, { High: 1 }), scan("Gitleaks Scan", null, { Critical: 2 })], [])
    );

    expect(code.value).toMatchObject({ state: "data", counts: counts({ High: 1 }), secrets: counts({ Critical: 2 }) });
  });

  it("takes the Image verdict from its most severe scan, and gives the Image level no secrets", () => {
    const { image } = levelVerdicts(
      levelsOf(
        [],
        [
          scan("Trivy Scan", null, { High: 3 }),
          scan("Anchore Grype", null, { Critical: 1 }),
          scan("Trivy Scan", "busybox"),
        ]
      )
    );

    expect(image.value).toEqual({
      state: "data",
      counts: counts({ Critical: 1 }),
      lastUpload: "2026-12-01T13:02:03Z",
    });
  });

  it("says there is no scan data at a level without a scan", () => {
    const { code, image, runtime } = levelVerdicts(levelsOf([], []));

    expect([code.value.state, image.value.state, runtime.value.state]).toEqual([
      "noScanData",
      "noScanData",
      "noScanData",
    ]);
    expect(runtime.covers).toBe("every Environment");
  });
});

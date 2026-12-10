import { describe, expect, it } from "vitest";
import { NO_FINDING_COUNTS, type SeverityCounts } from "./constants.js";
import {
  compareCandidates,
  compareEntityRank,
  findingsVerdict,
  needsAttention,
  scanLevelVerdict,
  verdictBucket,
  worstOf,
  type FindingCandidate,
} from "./verdict.js";

const counts = (partial: Partial<SeverityCounts>): SeverityCounts => ({ ...NO_FINDING_COUNTS, ...partial });

const scan = (name: string, partial: Partial<SeverityCounts> | null, lastUpload: string | null = null) => ({
  name,
  counts: partial === null ? null : counts(partial),
  lastUpload,
});

describe("worstOf and needsAttention", () => {
  it("give the first severity with a finding and its count", () => {
    expect(worstOf(counts({ High: 4, Info: 21 }))).toEqual({ severity: "High", count: 4 });
    expect(worstOf(NO_FINDING_COUNTS)).toBeNull();
  });

  it("call for attention only for an active Critical or High finding", () => {
    expect(needsAttention(counts({ Critical: 1 }))).toBe(true);
    expect(needsAttention(counts({ High: 2, Info: 3 }))).toBe(true);
    expect(needsAttention(counts({ Medium: 40, Low: 2 }))).toBe(false);
    expect(needsAttention(NO_FINDING_COUNTS)).toBe(false);
  });
});

describe("compareCandidates", () => {
  it("puts the lower order first of equal counts, before the name: the order of the caller's answer", () => {
    const rows = [
      { ...scan("a-third-party-image", { High: 1 }), order: 1 },
      { ...scan("z-own-image", { High: 1 }), order: 0 },
    ].sort(compareCandidates);

    expect(rows.map((row) => row.name)).toEqual(["z-own-image", "a-third-party-image"]);
  });

  it("puts Critical 1 before High 200", () => {
    const rows = [scan("high", { High: 200 }), scan("critical", { Critical: 1 })].sort(compareCandidates);

    expect(rows.map((row) => row.name)).toEqual(["critical", "high"]);
  });

  it("puts Trivy Scan (Critical 1, High 2) before Anchore Grype (Critical 1, High 1)", () => {
    const rows = [scan("Anchore Grype", { Critical: 1, High: 1 }), scan("Trivy Scan", { Critical: 1, High: 2 })].sort(
      compareCandidates
    );

    expect(rows.map((row) => row.name)).toEqual(["Trivy Scan", "Anchore Grype"]);
  });

  it("orders equal counts by name, code unit by code unit, as the server and every browser do", () => {
    const rows = [scan("alpha", { High: 1 }), scan("Zeta", { High: 1 }), scan("beta", { High: 1 })].sort(
      compareCandidates
    );

    expect(rows.map((row) => row.name)).toEqual(["Zeta", "alpha", "beta"]);
  });

  it("puts the rows with findings first, then Clean, Not running and No scan data, each by name", () => {
    const rows: FindingCandidate[] = [
      { name: "b-no-scan", counts: null },
      { name: "a-closed", counts: counts({ Critical: 9 }), running: false },
      { name: "b-clean", counts: NO_FINDING_COUNTS },
      { name: "a-no-scan", counts: null },
      { name: "low", counts: counts({ Low: 1 }) },
      { name: "a-clean", counts: NO_FINDING_COUNTS },
      { name: "critical", counts: counts({ Critical: 1 }) },
    ];

    expect([...rows].sort(compareCandidates).map((row) => row.name)).toEqual([
      "critical",
      "low",
      "a-clean",
      "b-clean",
      "a-closed",
      "a-no-scan",
      "b-no-scan",
    ]);
  });
});

describe("findingsVerdict", () => {
  it("takes the Image part from the most severe scan, never from a sum", () => {
    const verdict = findingsVerdict({
      vulnerabilities: [scan("Anchore Grype", { Critical: 1, High: 1 }), scan("Trivy Scan", { Critical: 1, High: 2 })],
    });

    expect(verdict.state).toBe("data");
    expect(verdict.vulnerabilities).toMatchObject({
      name: "Trivy Scan",
      counts: counts({ Critical: 1, High: 2 }),
      worst: { severity: "Critical", count: 1 },
    });
    expect(verdict).not.toHaveProperty("secrets");
  });

  it("gives a clean vulnerabilities part and a High secrets part for a Gitleaks High beside a clean Semgrep", () => {
    const verdict = findingsVerdict({
      vulnerabilities: [scan("Semgrep JSON Report", {})],
      secrets: [scan("Gitleaks Scan", { High: 1 })],
    });

    expect(verdict.state).toBe("data");
    expect(verdict.vulnerabilities).toMatchObject({ name: "Semgrep JSON Report", worst: null });
    expect(verdict.secrets).toMatchObject({ name: "Gitleaks Scan", worst: { severity: "High", count: 1 } });
    expect(verdict.worst).toEqual({ kind: "secrets", severity: "High", count: 1 });
  });

  it("takes each part from the worst container of its kind and carries the container back", () => {
    const nginx = { workload: "deployment/web", container: "nginx" };
    const app = { workload: "deployment/web", container: "app" };
    const verdict = findingsVerdict({
      vulnerabilities: [
        { name: "nginx", counts: counts({ High: 2 }), ref: nginx },
        { name: "app", counts: counts({ Critical: 3 }), ref: app },
      ],
      secrets: [
        { name: "nginx", counts: counts({ Low: 5 }), ref: nginx },
        { name: "app", counts: counts({ Medium: 1 }), ref: app },
      ],
    });

    expect(verdict.vulnerabilities).toMatchObject({ name: "app", ref: app, worst: { severity: "Critical", count: 3 } });
    expect(verdict.secrets).toMatchObject({ name: "app", ref: app, worst: { severity: "Medium", count: 1 } });
    expect(verdict.worst).toEqual({ kind: "vulnerabilities", severity: "Critical", count: 3 });
  });

  it("carries the flag of a cut secrets list on its part", () => {
    const verdict = findingsVerdict({
      vulnerabilities: [],
      secrets: [{ name: "app", counts: counts({ High: 500 }), truncated: true }],
    });

    expect(verdict.secrets).toMatchObject({ truncated: true });
    expect(verdict.vulnerabilities).toBeNull();
  });

  describe("the level state", () => {
    it("is data when a part has an active finding", () => {
      expect(findingsVerdict({ vulnerabilities: [scan("Trivy Scan", { Low: 1 })] }).state).toBe("data");
    });

    it("is clean when scans exist and none has an active finding", () => {
      const verdict = findingsVerdict({ vulnerabilities: [scan("Trivy Scan", {})], secrets: [scan("Gitleaks", {})] });

      expect(verdict.state).toBe("clean");
      expect(verdict.worst).toBeNull();
    });

    it("is not running when every container is closed, whatever their counts", () => {
      const verdict = findingsVerdict({
        vulnerabilities: [{ name: "app", counts: counts({ Critical: 4 }), running: false }],
        secrets: [{ name: "app", counts: null, running: false }],
      });

      expect(verdict).toMatchObject({ state: "notRunning", vulnerabilities: null, secrets: null, worst: null });
    });

    it("is no scan data when no scan exists", () => {
      expect(findingsVerdict({ vulnerabilities: [] })).toMatchObject({ state: "noScanData", vulnerabilities: null });
    });

    it("is no scan data when no running container has a report", () => {
      const verdict = findingsVerdict({
        vulnerabilities: [
          { name: "app", counts: null },
          { name: "old", counts: counts({ High: 1 }), running: false },
        ],
      });

      expect(verdict.state).toBe("noScanData");
    });

    it("leaves the closed containers out of a level that has running ones", () => {
      const verdict = findingsVerdict({
        vulnerabilities: [
          { name: "old", counts: counts({ Critical: 9 }), running: false },
          { name: "app", counts: NO_FINDING_COUNTS },
        ],
      });

      expect(verdict).toMatchObject({ state: "clean", vulnerabilities: { name: "app" } });
    });

    it("decides by the vulnerabilities of a container that has no secrets report", () => {
      const verdict = findingsVerdict({
        vulnerabilities: [{ name: "app", counts: counts({ High: 2 }) }],
        secrets: [{ name: "app", counts: null }],
      });

      expect(verdict).toMatchObject({ state: "data", secrets: null });
    });
  });

  it("tells a level without a secrets kind from a level without a secrets scan", () => {
    expect(findingsVerdict({ vulnerabilities: [scan("Trivy Scan", {})] })).not.toHaveProperty("secrets");
    expect(findingsVerdict({ vulnerabilities: [scan("Semgrep", {})], secrets: [] })).toHaveProperty("secrets", null);
  });

  it("dates the verdict by the newest upload of the counted scans, not by the part", () => {
    const verdict = findingsVerdict({
      vulnerabilities: [
        scan("a-scan", {}, "2026-11-23T12:09:00Z"),
        scan("b-scan", {}, "2026-12-01T15:02:00Z"),
        { ...scan("closed", {}, "2026-12-05T09:00:00Z"), running: false },
      ],
      secrets: [scan("gitleaks", {}, "2026-11-30T08:00:00Z")],
    });

    expect(verdict.vulnerabilities?.name).toBe("a-scan");
    expect(verdict.lastUpload).toBe("2026-12-01T15:02:00Z");
  });
});

describe("scanLevelVerdict", () => {
  const levelScan = (
    level: "code" | "image",
    scanner: string,
    image: string | null,
    partial: Partial<SeverityCounts>
  ) => ({
    ref: { level, branch: "main", scanner, image },
    counts: counts(partial),
    date: "2026-12-09T10:00:00Z",
  });
  const semgrep = levelScan("code", "Semgrep JSON Report", null, { High: 1 });
  const gitleaks = levelScan("code", "Gitleaks Scan", null, { Critical: 2 });
  const ownTrivy = levelScan("image", "Trivy Scan", "registry/app", { High: 2 });
  const thirdParty = levelScan("image", "Trivy Scan", "docker.io/busybox", { High: 2 });

  it("reads Code from its vulnerabilities scan and, apart, from its secrets scan", () => {
    const verdict = scanLevelVerdict([ownTrivy, semgrep, gitleaks], "code");

    expect(verdict.vulnerabilities?.ref).toBe(semgrep);
    expect(verdict.secrets?.ref).toBe(gitleaks);
    expect(verdict.vulnerabilities?.counts).toEqual(counts({ High: 1 }));
  });

  it("reads Image from its most severe scan, the earlier one of equal counts", () => {
    expect(scanLevelVerdict([semgrep, ownTrivy, thirdParty], "image").vulnerabilities?.ref).toBe(ownTrivy);
    expect(scanLevelVerdict([thirdParty, ownTrivy], "image").vulnerabilities?.ref).toBe(thirdParty);
    expect(scanLevelVerdict([semgrep], "image").state).toBe("noScanData");
  });
});

describe("verdictBucket", () => {
  it("is the worst severity of a target with findings, else the word of its state", () => {
    expect(verdictBucket(findingsVerdict({ vulnerabilities: [scan("a", { Medium: 2 })] }))).toBe("Medium");
    expect(verdictBucket(findingsVerdict({ vulnerabilities: [scan("a", {})] }))).toBe("Clean");
    expect(verdictBucket(findingsVerdict({ vulnerabilities: [] }))).toBe("No scan data");
    expect(
      verdictBucket(findingsVerdict({ vulnerabilities: [{ name: "a", counts: NO_FINDING_COUNTS, running: false }] }))
    ).toBe("Not running");
  });
});

describe("compareEntityRank", () => {
  const entity = (name: string, vulnerabilities: Partial<SeverityCounts> | null, secrets: Partial<SeverityCounts>) => ({
    name,
    verdict: findingsVerdict({
      vulnerabilities: vulnerabilities === null ? [] : [scan("v", vulnerabilities)],
      secrets: [scan("s", secrets)],
    }),
  });

  it("ranks by the more severe part, its count at that severity, its next severities, then the name", () => {
    const rows = [
      entity("high-3", { High: 3 }, {}),
      entity("secret-critical", { Low: 9 }, { Critical: 1 }),
      entity("high-3-medium", { High: 3, Medium: 1 }, {}),
      entity("b-high-2", { High: 2 }, { High: 2 }),
      entity("a-high-2", { High: 2 }, {}),
      entity("clean", null, {}),
      { name: "a-no-part", verdict: findingsVerdict({ vulnerabilities: [] }) },
    ].sort(compareEntityRank);

    expect(rows.map((row) => row.name)).toEqual([
      "secret-critical",
      "high-3-medium",
      "high-3",
      "a-high-2",
      "b-high-2",
      "clean",
      "a-no-part",
    ]);
  });
});

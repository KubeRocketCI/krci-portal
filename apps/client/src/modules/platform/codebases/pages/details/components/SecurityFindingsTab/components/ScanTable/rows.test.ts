import { NO_FINDING_COUNTS, type CodebaseScan } from "@my-project/shared";
import { describe, expect, it } from "vitest";
import { scanRowCaption, scanRowTarget, scanTableRowName, scanTableRows } from "./rows";

function scan(scanner: string, branch = "main", image: string | null = "registry.example.test/app"): CodebaseScan {
  return {
    ref: { level: image === null ? "code" : "image", branch, scanner, image },
    ownImage: image !== null,
    version: "1.0.0",
    date: "2026-12-01T13:02:03Z",
    counts: NO_FINDING_COUNTS,
    triaged: 0,
    testUrl: "https://dd.test/test/1",
    productUrl: "https://dd.test/asset/1",
  };
}

const page = (branches: { branch: string; scans: CodebaseScan[] }[]) => ({
  state: "data" as const,
  branches,
  hasMore: false,
});

describe("scanTableRows", () => {
  it("lists the scans of the default branch, and the scans of the loaded pages of other branches after them", () => {
    const trivy = scan("Trivy Scan");
    const other = scan("Trivy Scan", "feature-x", "busybox");

    const rows = scanTableRows("main", [trivy], [page([{ branch: "feature-x", scans: [other] }])]);

    expect(rows.map((row) => (row.kind === "scan" ? row.scan : row))).toEqual([trivy, other]);
  });

  it("lists a branch once though two loaded pages hold it, and the default branch only with its own scans", () => {
    const trivy = scan("Trivy Scan");
    const other = scan("Trivy Scan", "feature-x", "busybox");

    const rows = scanTableRows(
      "main",
      [trivy],
      [
        page([{ branch: "feature-x", scans: [other] }]),
        page([
          { branch: "feature-x", scans: [other] },
          { branch: "main", scans: [trivy] },
        ]),
      ]
    );

    expect(rows.map((row) => (row.kind === "scan" ? row.scan : row))).toEqual([trivy, other]);
  });

  it("gives a branch without a scan of the level one row that says so, the default branch too", () => {
    const rows = scanTableRows("main", [], [page([{ branch: "feature-x", scans: [] }])]);

    expect(rows).toEqual([
      { kind: "noScanData", id: '["main"]', branch: "main" },
      { kind: "noScanData", id: '["feature-x"]', branch: "feature-x" },
    ]);
  });

  it("names the scanner of the two scans of one image on one branch, on any page", () => {
    const rows = scanTableRows(
      "main",
      [scan("Trivy Scan"), scan("Anchore Grype"), scan("Trivy Scan", "main", "busybox")],
      [page([{ branch: "feature-x", scans: [scan("Trivy Scan", "feature-x"), scan("Anchore Grype", "feature-x")] }])]
    );

    expect(rows.map((row) => row.kind === "scan" && row.named)).toEqual([true, true, false, true, true]);
  });

  it("keys every row apart", () => {
    const rows = scanTableRows(
      "main",
      [scan("Trivy Scan"), scan("Anchore Grype")],
      [page([{ branch: "x", scans: [] }])]
    );

    expect(new Set(rows.map((row) => row.id)).size).toBe(rows.length);
  });
});

describe("scanRowCaption and scanRowTarget", () => {
  it("name a row by its level, its report kind or image, its branch, and its scanner only where two scans share the image", () => {
    const semgrep = scan("Semgrep JSON Report", "main", null);
    const trivy = scan("Trivy Scan");

    expect(scanRowCaption(semgrep, false)).toBe("Code · Vulnerabilities · branch main");
    expect(scanRowCaption(trivy, false)).toBe("Image · registry.example.test/app · branch main");
    expect(scanRowCaption(trivy, true)).toBe("Image · registry.example.test/app · Trivy Scan · branch main");
    expect(scanRowTarget(semgrep, false)).toBe("Code vulnerabilities on branch main");
    expect(scanRowTarget(trivy, true)).toBe("registry.example.test/app, Trivy Scan, on branch main");
  });
});

describe("scanTableRowName", () => {
  it("names a scan row by what its links open, a branch without a scan by the branch, and an unknown default branch as the default branch", () => {
    const trivy = scan("Trivy Scan");
    const [scanRow, withoutScan] = scanTableRows("main", [trivy], [page([{ branch: "feature-x", scans: [] }])]);
    const [unknownDefault] = scanTableRows(null, []);

    expect(scanTableRowName(scanRow)).toBe("registry.example.test/app on branch main");
    expect(scanTableRowName(withoutScan)).toBe("branch feature-x");
    expect(scanTableRowName(unknownDefault)).toBe("default branch");
  });
});

import type { CodebaseScan, SeverityCounts } from "@my-project/shared";
import { severityCounts as counts } from "@/modules/platform/security/components/shared/__fixtures__/severityCounts";
import { describe, expect, it, vi } from "vitest";
import { levelVerdicts } from "@/modules/platform/security/components/defectdojo/SecurityStatus/levelVerdicts";
import { recordedCodebase } from "./__fixtures__/seed";
import {
  defaultBranchText,
  largestTotal,
  scanRowName,
  scansSharingImage,
  shownColumns,
  TAG_FROM_PX,
  UPLOADED_FROM_PX,
} from "./levels";

// The recorded fixtures import the hooks that read them, which import the client.
vi.mock("@/core/providers/trpc", () => ({ useTRPCClient: vi.fn() }));

function scan(scanner: string, overrides: Partial<CodebaseScan["ref"]> = {}, found: Partial<SeverityCounts> = {}) {
  const level = scanner === "Semgrep JSON Report" || scanner === "Gitleaks Scan" ? "code" : "image";
  return {
    ref: {
      level,
      branch: "main",
      scanner,
      image: level === "image" ? "registry.example.test/app" : null,
      ...overrides,
    },
    ownImage: level === "image",
    version: "1.0.0",
    date: "2026-12-01T13:02:03Z",
    counts: counts(found),
    triaged: 0,
    testUrl: "https://dd.test/test/1",
    productUrl: "https://dd.test/asset/1",
  } as CodebaseScan;
}

describe("levelVerdicts on the tab's answer", () => {
  it("reads the recorded answer of the test-go-app codebase", () => {
    const { summary } = recordedCodebase("testGoApp");
    if (summary.state !== "data") throw new Error("The recording holds no data");

    const { code, image, runtime } = levelVerdicts(summary);

    expect(code.value.state).toBe("clean");
    expect(image.value).toMatchObject({ state: "data", counts: { Critical: 1 } });
    expect(runtime.value).toMatchObject({
      state: "data",
      counts: { Critical: 0, High: 2 },
      secrets: { Critical: 1 },
    });
  });
});

describe("scansSharingImage", () => {
  it("names the scans of an image that two scans share on one branch, and no scan of an image scanned once", () => {
    const trivy = scan("Trivy Scan");
    const grype = scan("Anchore Grype");
    const busybox = scan("Trivy Scan", { image: "busybox" });
    const otherBranch = scan("Anchore Grype", { image: "busybox", branch: "feature-x" });

    expect([...scansSharingImage([trivy, grype, busybox, otherBranch])]).toEqual([trivy, grype]);
  });
});

describe("scanRowName", () => {
  it("names a Code row by its report kind and an Image row by its image", () => {
    expect(scanRowName(scan("Semgrep JSON Report"))).toBe("Vulnerabilities");
    expect(scanRowName(scan("Gitleaks Scan"))).toBe("Exposed secrets");
    expect(scanRowName(scan("Trivy Scan", { image: "busybox" }))).toBe("busybox");
  });
});

describe("shownColumns", () => {
  it.each([
    ["an unmeasured section", 0, { tag: true, uploaded: true }],
    ["a section too narrow for the image tag", TAG_FROM_PX - 1, { tag: false, uploaded: false }],
    ["a section wide enough for the image tag", TAG_FROM_PX, { tag: true, uploaded: false }],
    ["a section wide enough for the last upload", UPLOADED_FROM_PX, { tag: true, uploaded: true }],
  ])("shows on %s what its width holds", (_, width, shown) => {
    expect(shownColumns(width)).toEqual(shown);
  });
});

describe("defaultBranchText", () => {
  it("names the default branch, or says it is unknown", () => {
    expect(defaultBranchText("main")).toBe("Default branch main");
    expect(defaultBranchText(null)).toBe("Default branch unknown");
  });
});

describe("largestTotal", () => {
  it("is the largest total of active findings, missing counts left out, and 0 for none", () => {
    expect(largestTotal([counts({ High: 2 }), null, undefined, counts({ Critical: 1, Info: 21 })])).toBe(22);
    expect(largestTotal([])).toBe(0);
  });
});

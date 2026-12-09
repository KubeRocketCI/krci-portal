import type { FindingsSummary, FindingsSummaryPart, VulnerabilitiesRequest } from "@my-project/shared";
import { describe, expect, it } from "vitest";
import { listInputOf, pageState, showsList } from "./pageState";

const part = (
  scanType: FindingsSummaryPart["scanType"],
  state: FindingsSummaryPart["state"],
  total = 0
): FindingsSummaryPart => ({
  scanType,
  state,
  counts: { Critical: total, High: 0, Medium: 0, Low: 0, Info: 0 },
  total,
  lastUpload: state === "clean" ? "2026-12-01T10:00:00Z" : null,
  truncated: false,
});

const summary = (...parts: FindingsSummaryPart[]): FindingsSummary => ({ state: "data", parts });
const RUNTIME = "Trivy Operator Scan" as const;
const TRIVY = "Trivy Scan" as const;
const GRYPE = "Anchore Grype" as const;

describe("pageState: what the Vulnerabilities page shows from the summary", () => {
  it("is loading until the first answer, and failed when there is none and the read failed", () => {
    expect(pageState({ data: undefined, isError: false })).toEqual({ kind: "loading" });
    expect(pageState({ data: undefined, isError: true })).toEqual({ kind: "loadFailed" });
  });

  it("keeps the answer on screen when a later read fails: the stale tiles are better than none", () => {
    expect(pageState({ data: summary(part(RUNTIME, "data", 3)), isError: true })).toMatchObject({ kind: "blocks" });
  });

  it.each(["notConfigured", "unreachable"] as const)("takes the whole page for %s", (state) => {
    expect(pageState({ data: { state }, isError: false })).toEqual({ kind: state });
  });

  it("shows the state No scan data when no scan of the level has reported", () => {
    expect(pageState({ data: summary(part(RUNTIME, "noScanData")), isError: false })).toEqual({ kind: "noScanData" });
    expect(pageState({ data: summary(part(TRIVY, "noScanData"), part(GRYPE, "noScanData")), isError: false })).toEqual({
      kind: "noScanData",
    });
  });

  it("draws a block per scan and the list when a scan has findings", () => {
    const parts = [part(RUNTIME, "data", 3)];

    expect(pageState({ data: summary(...parts), isError: false })).toEqual({
      kind: "blocks",
      parts,
      showList: true,
      scoped: false,
    });
  });

  it("draws no list for a scope with no finding to list: clean, not running", () => {
    expect(pageState({ data: summary(part(RUNTIME, "clean")), isError: false })).toMatchObject({
      kind: "blocks",
      showList: false,
    });
    expect(pageState({ data: summary(part(RUNTIME, "notRunning")), isError: false })).toMatchObject({
      kind: "blocks",
      showList: false,
    });
  });

  it("keeps the caption of a scan without data beside the tiles of the other scan", () => {
    const parts = [part(TRIVY, "data", 4), part(GRYPE, "noScanData")];

    expect(pageState({ data: summary(...parts), isError: false })).toEqual({
      kind: "blocks",
      parts,
      showList: true,
      scoped: false,
    });
  });

  it("scopes the tiles to their scan only when two blocks draw tiles", () => {
    expect(pageState({ data: summary(part(TRIVY, "data", 4), part(GRYPE, "data", 2)), isError: false })).toMatchObject({
      showList: true,
      scoped: true,
    });
    expect(pageState({ data: summary(part(TRIVY, "data", 4), part(GRYPE, "clean")), isError: false })).toMatchObject({
      scoped: false,
    });
  });

  it("draws both blocks as states, with no list, when both scans are clean or one is clean and one has no data", () => {
    expect(pageState({ data: summary(part(TRIVY, "clean"), part(GRYPE, "clean")), isError: false })).toMatchObject({
      kind: "blocks",
      showList: false,
    });
    expect(pageState({ data: summary(part(TRIVY, "clean"), part(GRYPE, "noScanData")), isError: false })).toMatchObject(
      {
        kind: "blocks",
        showList: false,
      }
    );
  });
});

describe("listInputOf: the request of the list", () => {
  const input: VulnerabilitiesRequest = {
    level: "image",
    namespace: "krci",
    state: "active",
    severity: "High",
    scanner: GRYPE,
    page: 0,
    pageSize: 25,
  };
  const stateOf = (...parts: FindingsSummaryPart[]) => pageState({ data: summary(...parts), isError: false });

  it("keeps the scan where two blocks draw tiles, and while the summary loads", () => {
    expect(listInputOf(input, stateOf(part(TRIVY, "data", 4), part(GRYPE, "data", 2)))).toBe(input);
    expect(listInputOf(input, pageState({ data: undefined, isError: false }))).toBe(input);
  });

  it("drops a scan whose block is gone: the list holds what the tile that is left counts", () => {
    expect(listInputOf(input, stateOf(part(TRIVY, "data", 4), part(GRYPE, "clean")))).toEqual({
      ...input,
      scanner: undefined,
    });
  });

  it("leaves a request with no scan as it is", () => {
    const request: VulnerabilitiesRequest = { ...input, scanner: undefined };

    expect(listInputOf(request, stateOf(part(TRIVY, "data", 4), part(GRYPE, "clean")))).toBe(request);
  });
});

describe("showsList", () => {
  it("is true while the summary loads and where a scan has findings, false in every other state", () => {
    expect(showsList({ kind: "loading" })).toBe(true);
    expect(showsList(pageState({ data: summary(part(RUNTIME, "data", 3)), isError: false }))).toBe(true);
    expect(showsList(pageState({ data: summary(part(RUNTIME, "clean")), isError: false }))).toBe(false);
    expect(showsList({ kind: "loadFailed" })).toBe(false);
    expect(showsList({ kind: "noScanData" })).toBe(false);
  });
});

/**
 * The count of a findings scope against a stub DefectDojo that answers the way the findings list does: a `count` of the
 * rows that match the query, and the rows of the page asked for. The stub keeps every request, so the tests see what
 * a count costs.
 */
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COUNT_OFFSET } from "./constants.js";
import { countFindings } from "./count.js";
import { DefectDojoClient, resetIdCaches, type DefectDojoSeverity } from "./index.js";

const SCOPE = { testTags: { all: ["report-kind:vulnerabilityreport"] } } as const;
const KNOWN_SCAN_TYPES: Record<string, number> = { "Trivy Scan": 11, "Trivy Operator Scan": 12 };

let stub: http.Server;
let requests: URL[];
let findings: DefectDojoSeverity[];

beforeEach(async () => {
  resetIdCaches();
  requests = [];
  findings = [];
  stub = http.createServer((request, response) => {
    const url = new URL(request.url ?? "", "http://stub");
    requests.push(url);
    response.writeHead(200, { "content-type": "application/json" });

    if (url.pathname === "/api/v2/product_types/") {
      return response.end(JSON.stringify({ results: [{ id: 1, name: "KubeRocketCI" }] }));
    }
    if (url.pathname === "/api/v2/test_types/") {
      const name = url.searchParams.get("name") ?? "";
      const id = KNOWN_SCAN_TYPES[name];
      return response.end(JSON.stringify({ results: id === undefined ? [] : [{ id, name }] }));
    }

    const severities = url.searchParams.get("severity")?.split(",");
    const matching = findings.filter((severity) => !severities || severities.includes(severity));
    // DefectDojo answers a page past the end with the count and no row.
    return response.end(JSON.stringify({ count: matching.length, results: [] }));
  });
  await new Promise<void>((resolve) => stub.listen(0, "127.0.0.1", resolve));
});

afterEach(async () => {
  vi.restoreAllMocks();
  stub.closeAllConnections();
  await new Promise<void>((resolve) => stub.close(() => resolve()));
});

function createClient(): DefectDojoClient {
  return new DefectDojoClient({
    apiBaseURL: `http://127.0.0.1:${(stub.address() as AddressInfo).port}`,
    token: "stub-token",
  });
}

const findingRequests = () => requests.filter((url) => url.pathname === "/api/v2/findings/");
const lookups = (path: string) => requests.filter((url) => url.pathname === path);

describe("countFindings", () => {
  it("returns the total of the scope and asks for one row, far past the end of the list", async () => {
    findings = ["Critical", "High", "High", "Low"];

    const result = await countFindings(createClient(), { scope: SCOPE, scanTypes: ["Trivy Operator Scan"] });

    expect(result).toEqual({ state: "data", data: 4 });
    expect(findingRequests()).toHaveLength(1);
    expect(findingRequests()[0]?.searchParams.get("limit")).toBe("1");
    expect(findingRequests()[0]?.searchParams.get("offset")).toBe(String(COUNT_OFFSET));
  });

  it("does not ask for the test of a row: a count needs no prefetch", async () => {
    findings = ["High"];

    await countFindings(createClient(), { scope: SCOPE, scanTypes: ["Trivy Operator Scan"] });

    expect(findingRequests()[0]?.searchParams.has("prefetch")).toBe(false);
  });

  it("counts one severity when the query names it", async () => {
    findings = ["Critical", "High", "High", "Low"];

    const result = await countFindings(createClient(), {
      scope: SCOPE,
      scanTypes: ["Trivy Operator Scan"],
      severities: ["High"],
    });

    expect(result).toEqual({ state: "data", data: 2 });
  });

  it("counts zero for a scope without a finding", async () => {
    const result = await countFindings(createClient(), { scope: SCOPE, scanTypes: ["Trivy Operator Scan"] });

    expect(result).toEqual({ state: "data", data: 0 });
  });

  it("looks the ids up once for five counts that start together on a cold cache", async () => {
    findings = ["Critical", "High", "Medium", "Low", "Info"];
    const client = createClient();

    const results = await Promise.all(
      (["Critical", "High", "Medium", "Low", "Info"] as const).map((severity) =>
        countFindings(client, { scope: SCOPE, scanTypes: ["Trivy Operator Scan"], severities: [severity] })
      )
    );

    expect(results.map((result) => result.state === "data" && result.data)).toEqual([1, 1, 1, 1, 1]);
    expect(findingRequests()).toHaveLength(5);
    expect(lookups("/api/v2/product_types/")).toHaveLength(1);
    expect(lookups("/api/v2/test_types/")).toHaveLength(1);
  });

  it("answers no scan data for a scan type DefectDojo has never imported, and reads no finding", async () => {
    const result = await countFindings(createClient(), { scope: SCOPE, scanTypes: ["Anchore Grype"] });

    expect(result).toEqual({ state: "noScanData" });
    expect(findingRequests()).toEqual([]);
  });

  it("is unreachable when DefectDojo answers with a server error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    stub.removeAllListeners("request");
    stub.on("request", (_, response) => response.writeHead(503).end("upstream down"));

    const result = await countFindings(createClient(), { scope: SCOPE, scanTypes: ["Trivy Operator Scan"] });

    expect(result).toEqual({ state: "unreachable" });
  });
});

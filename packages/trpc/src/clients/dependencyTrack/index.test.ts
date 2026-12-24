import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { TRPCError } from "@trpc/server";
import { DependencyTrackClient } from "./index.js";

const originalEnv = process.env;

describe("createDependencyTrackClient", () => {
  beforeEach(() => {
    vi.resetModules();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("should throw when DEPENDENCY_TRACK_URL is not set", async () => {
    delete process.env.DEPENDENCY_TRACK_URL;
    const { createDependencyTrackClient } = await import("./index.js");

    expect(() => createDependencyTrackClient()).toThrow("DEPENDENCY_TRACK_URL");
  });

  it("attaches an HttpNotConfiguredError cause when DEPENDENCY_TRACK_URL is missing", async () => {
    delete process.env.DEPENDENCY_TRACK_URL;
    const { createDependencyTrackClient } = await import("./index.js");

    let caught: unknown;
    try {
      createDependencyTrackClient();
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(TRPCError);
    const trpcErr = caught as TRPCError;
    expect(trpcErr.code).toBe("INTERNAL_SERVER_ERROR");
    expect(trpcErr.cause).toMatchObject({ name: "HttpNotConfiguredError", service: "Dependency-Track" });
  });

  it("should throw when DEPENDENCY_TRACK_API_KEY is not set", async () => {
    process.env.DEPENDENCY_TRACK_URL = "https://dt.example.com";
    delete process.env.DEPENDENCY_TRACK_API_KEY;
    const { createDependencyTrackClient } = await import("./index.js");

    expect(() => createDependencyTrackClient()).toThrow("DEPENDENCY_TRACK_API_KEY");
  });

  it("attaches an HttpNotConfiguredError cause when DEPENDENCY_TRACK_API_KEY is missing", async () => {
    process.env.DEPENDENCY_TRACK_URL = "https://dt.example.com";
    delete process.env.DEPENDENCY_TRACK_API_KEY;
    const { createDependencyTrackClient } = await import("./index.js");

    let caught: unknown;
    try {
      createDependencyTrackClient();
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(TRPCError);
    const trpcErr = caught as TRPCError;
    expect(trpcErr.code).toBe("INTERNAL_SERVER_ERROR");
    expect(trpcErr.cause).toMatchObject({ name: "HttpNotConfiguredError", service: "Dependency-Track" });
  });

  it("should return client when env is configured", async () => {
    process.env.DEPENDENCY_TRACK_URL = "https://dt.example.com";
    process.env.DEPENDENCY_TRACK_API_KEY = "api-key";
    const { createDependencyTrackClient } = await import("./index.js");

    const client = createDependencyTrackClient();

    expect(client).toBeDefined();
    expect(typeof client.getProjects).toBe("function");
    expect(typeof client.getProject).toBe("function");
  });
});

describe("DependencyTrackClient", () => {
  const client = new DependencyTrackClient({ apiBaseURL: "https://dt.example.com", apiKey: "key" });

  function stubList(records: unknown[], headers?: HeadersInit) {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(records, { headers })));
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("should throw when apiBaseURL is empty", () => {
    expect(
      () =>
        new DependencyTrackClient({
          apiBaseURL: "",
          apiKey: "key",
        })
    ).toThrow("API base URL is not configured");
  });

  it("should throw when apiKey is empty", () => {
    expect(
      () =>
        new DependencyTrackClient({
          apiBaseURL: "https://dt.example.com",
          apiKey: "",
        })
    ).toThrow("API key is not configured");
  });

  it("should create instance with valid config", () => {
    const client = new DependencyTrackClient({
      apiBaseURL: "https://dt.example.com",
      apiKey: "key",
    });
    expect(client).toBeInstanceOf(DependencyTrackClient);
  });

  describe("records with a field that Dependency-Track leaves out", () => {
    const total = { "x-total-count": "2" };
    const ownId = "GHSA-p6mc-m468-83gw";
    const finding = {
      component: { uuid: "c1", name: "lodash", version: "4.17.15" },
      vulnerability: { vulnId: ownId, source: "GITHUB", severity: "HIGH", aliases: [] },
      analysis: { state: "IN_TRIAGE", isSuppressed: true },
      attribution: { analyzerIdentity: "INTERNAL_ANALYZER", attributedOn: 1 },
      matrix: "p1:c1:v1",
    };

    it("gives a project with no version an empty one", async () => {
      stubList(
        [
          { uuid: "p1", name: "platform" },
          { uuid: "p2", name: "my-service", version: "main" },
        ],
        total
      );

      const { projects } = await client.getProjects({});

      expect(projects.map((project) => project.version)).toEqual(["", "main"]);
    });

    it("gives a component with no version an empty one", async () => {
      stubList(
        [
          { uuid: "c1", name: "lodash" },
          { uuid: "c2", name: "axios", version: "1.7.0" },
        ],
        total
      );

      const { components } = await client.getComponents("p1", {});

      expect(components.map((component) => component.version)).toEqual(["", "1.7.0"]);
    });

    it("gives NOT_SET to a policy violation that nobody has audited", async () => {
      const analysis = { analysisState: "APPROVED", isSuppressed: true };
      stubList([
        { uuid: "v1", type: "LICENSE" },
        { uuid: "v2", type: "LICENSE", analysis },
      ]);

      const violations = await client.getViolationsByProject("p1", {});

      expect(violations.map((violation) => violation.analysis)).toEqual([
        { analysisState: "NOT_SET", isSuppressed: false },
        analysis,
      ]);
    });

    it("gives NOT_SET and UNASSIGNED to a finding with no state and no severity", async () => {
      const { severity: _severity, aliases: _aliases, ...vulnerability } = finding.vulnerability;
      stubList([finding, { ...finding, vulnerability, analysis: { isSuppressed: false } }]);

      await expect(client.getFindingsByProject("p1", {})).resolves.toEqual([
        finding,
        {
          ...finding,
          vulnerability: { ...finding.vulnerability, severity: "UNASSIGNED" },
          analysis: { state: "NOT_SET", isSuppressed: false },
        },
      ]);
    });

    it("gives each alias of a finding once with its source, without the id of the finding itself", async () => {
      const aliases = [
        { cveId: "CVE-1", ghsaId: ownId },
        { cveId: "CVE-1", ghsaId: "GHSA-2", osvId: "OSV-3", snykId: "SNYK-4", sonatypeId: "sonatype-5", vulnDbId: "6" },
        {},
      ];
      stubList([{ ...finding, vulnerability: { ...finding.vulnerability, aliases } }]);

      const [{ vulnerability }] = await client.getFindingsByProject("p1", {});

      expect(vulnerability.aliases).toEqual([
        { source: "NVD", vulnId: "CVE-1" },
        { source: "GITHUB", vulnId: "GHSA-2" },
        { source: "OSV", vulnId: "OSV-3" },
        { source: "SNYK", vulnId: "SNYK-4" },
        { source: "OSSINDEX", vulnId: "sonatype-5" },
        { source: "VULNDB", vulnId: "6" },
      ]);
    });
  });

  describe("x-total-count", () => {
    it("getProjects reads totalCount from the x-total-count header", async () => {
      stubList([], { "x-total-count": "42" });

      await expect(client.getProjects({ pageNumber: 0, pageSize: 25 })).resolves.toEqual({
        projects: [],
        totalCount: 42,
      });
    });

    it("getProjects throws when x-total-count is absent", async () => {
      stubList([]);

      await expect(client.getProjects({ pageNumber: 0, pageSize: 25 })).rejects.toThrow(
        "Dependency-Track response has no valid X-Total-Count header (got null)"
      );
    });

    it.each(["42broken", "1.5", "-1", "", "NaN"])(
      "getProjects throws for a malformed x-total-count (%j)",
      async (raw) => {
        stubList([], { "x-total-count": raw });

        await expect(client.getProjects({ pageNumber: 0, pageSize: 25 })).rejects.toThrow(
          `Dependency-Track response has no valid X-Total-Count header (got ${JSON.stringify(raw)})`
        );
      }
    );
  });
});

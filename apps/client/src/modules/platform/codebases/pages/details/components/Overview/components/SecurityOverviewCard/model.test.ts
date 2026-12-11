import { describe, expect, it, vi } from "vitest";
import { levelVerdicts } from "@/modules/platform/security/components/defectdojo/SecurityStatus/levelVerdicts";
import { severityCounts as counts } from "@/modules/platform/security/components/shared/__fixtures__/severityCounts";
import { recordedCodebase } from "../../../SecurityFindingsTab/__fixtures__/seed";
import { recorded, recordedOutage } from "../../__fixtures__/seed";
import { securityCardModel } from "./model";

// The recorded fixtures import the hook that reads them, which imports the client.
vi.mock("@/core/providers/trpc", () => ({ useTRPCClient: vi.fn() }));

describe("securityCardModel", () => {
  it("judges the recording of test-go-app as the level cards of its tab: one verdict and caption per level", () => {
    expect(securityCardModel({ data: recorded("test-go-app").line, error: null })).toEqual({
      kind: "levels",
      verdicts: {
        code: { value: { state: "clean", lastUpload: "2026-12-01T13:02:03.672185Z" }, covers: "default branch" },
        image: {
          value: {
            state: "data",
            counts: counts({ Critical: 1, High: 2, Medium: 1 }),
            lastUpload: "2026-12-01T13:02:38.673607Z",
          },
          covers: "most severe scan · default branch",
        },
        runtime: {
          value: {
            state: "data",
            counts: counts({ High: 2, Medium: 1 }),
            secrets: counts({ Critical: 1 }),
            lastUpload: "2026-12-09T10:42:50.963832Z",
          },
          covers: "most severe of 2 Environments",
          whereByKind: { vulnerabilities: "in demo / prod" },
          extraLines: [{ kind: "plain", text: "In demo / dev, the most severe of demo / dev, demo / prod" }],
          environment: { cdPipeline: "demo", stage: "dev" },
        },
      },
    });
  });

  it.each([
    ["test-go-app", "testGoApp"],
    ["krci-gitops", "krciGitops"],
  ] as const)("gives %s the verdicts the level cards give the tab's recording of the same testbed", (line, tab) => {
    const { summary } = recordedCodebase(tab);
    if (summary.state !== "data") throw new Error(`The tab's recording of ${line} holds no data`);

    expect(securityCardModel({ data: recorded(line).line, error: null })).toEqual({
      kind: "levels",
      verdicts: levelVerdicts(summary),
    });
  });

  it("names no Environment for a project that runs nowhere", () => {
    const model = securityCardModel({ data: recorded("krci-gitops").line, error: null });

    expect(model).toMatchObject({
      kind: "levels",
      verdicts: { runtime: { value: { state: "noScanData" }, covers: "every Environment" } },
    });
    expect(model.kind === "levels" && model.verdicts.runtime.environment).toBeUndefined();
  });

  it.each(["notConfigured", "unreachable"] as const)(
    "is one state of the whole card when DefectDojo is %s",
    (outage) => {
      expect(securityCardModel({ data: recordedOutage(outage, "test-go-app").line, error: null })).toEqual({
        kind: "state",
        value: { state: outage },
      });
    }
  );

  it("is loading before the first answer, and failed to load with the server's message after an error", () => {
    expect(securityCardModel({ data: undefined, error: null })).toEqual({ kind: "loading" });
    expect(securityCardModel({ data: undefined, error: new Error("stages is forbidden") })).toEqual({
      kind: "state",
      value: { state: "loadFailed", message: "stages is forbidden" },
    });
  });

  it("keeps the answer of an earlier fetch when a later one fails", () => {
    const model = securityCardModel({ data: recorded("krci-gitops").line, error: new Error("timeout") });

    expect(model.kind).toBe("levels");
  });
});

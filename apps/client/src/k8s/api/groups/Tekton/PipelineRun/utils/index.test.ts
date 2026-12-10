import { describe, expect, it, vi } from "vitest";
import * as utils from "./index";

vi.mock("@/modules/platform/tekton/pages/pipelinerun-details/route", () => {
  throw new Error("the PipelineRun details route module was loaded");
});

describe("PipelineRun utils barrel", () => {
  it("loads no route module: the details page imports the barrel", () => {
    expect(utils).toHaveProperty("getPipelineRunStatusDisplay");
  });
});

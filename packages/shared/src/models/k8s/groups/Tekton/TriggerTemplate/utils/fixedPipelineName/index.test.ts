import { describe, expect, it } from "vitest";
import type { TriggerTemplate } from "../../types.js";
import { fixedPipelineName } from "./index.js";

const template = (...resourcetemplates: unknown[]) =>
  ({ spec: { resourcetemplates } }) as Pick<TriggerTemplate, "spec">;

describe("fixedPipelineName", () => {
  it("gives the Pipeline of the first resource template", () => {
    expect(
      fixedPipelineName(
        template(
          { kind: "PipelineRun", spec: { pipelineRef: { name: "deploy-with-promote-approval" } } },
          { kind: "PipelineRun", spec: { pipelineRef: { name: "other" } } }
        )
      )
    ).toBe("deploy-with-promote-approval");
  });

  it("gives undefined for a parameter reference: each run names its own Pipeline", () => {
    expect(
      fixedPipelineName(template({ kind: "PipelineRun", spec: { pipelineRef: { name: "$(tt.params.pipelineName)" } } }))
    ).toBeUndefined();
  });

  it("gives undefined for a resource template with no Pipeline name", () => {
    expect(fixedPipelineName(template({ kind: "PipelineRun", spec: { pipelineSpec: { tasks: [] } } }))).toBeUndefined();
    expect(fixedPipelineName(template({ kind: "PipelineRun", spec: { pipelineRef: { name: "" } } }))).toBeUndefined();
  });

  it("gives undefined for a TriggerTemplate with no resource template, and for no TriggerTemplate", () => {
    expect(fixedPipelineName(template())).toBeUndefined();
    expect(fixedPipelineName({ spec: undefined } as Pick<TriggerTemplate, "spec">)).toBeUndefined();
    expect(fixedPipelineName(undefined)).toBeUndefined();
  });
});

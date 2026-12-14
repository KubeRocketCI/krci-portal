import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Stage } from "@my-project/shared";
import { TestProviders } from "@/test/utils";
import { EditStageFormProvider } from "../../providers/form/provider";
import { CleanTemplate, DeployTemplate } from "./index";

const mocks = vi.hoisted(() => ({
  openDialog: vi.fn(),
  watchedPipelineNames: [] as (string | undefined)[],
  existingPipelines: new Set<string>(),
  triggerTemplates: [] as unknown[],
}));

vi.mock("@/core/providers/Dialog/hooks", () => ({
  useDialogOpener: () => mocks.openDialog,
}));

vi.mock("@/k8s/api/groups/Tekton/TriggerTemplate", () => ({
  useTriggerTemplateWatchList: () => ({
    data: { array: mocks.triggerTemplates },
    query: { isLoading: false },
  }),
}));

vi.mock("@/k8s/api/groups/Tekton/Pipeline", () => ({
  usePipelineWatchItem: ({ name }: { name?: string }) => {
    mocks.watchedPipelineNames.push(name);
    const exists = !!name && mocks.existingPipelines.has(name);
    return { query: { data: exists ? { metadata: { name } } : undefined, isLoading: false } };
  },
}));

const triggerTemplate = (name: string, type: "deploy" | "clean", pipelineRefName: string) => ({
  metadata: { name, labels: { "app.edp.epam.com/pipelinetype": type } },
  spec: { resourcetemplates: [{ kind: "PipelineRun", spec: { pipelineRef: { name: pipelineRefName } } }] },
});

const stage = (triggerTemplateName: string, cleanTemplateName: string) =>
  ({
    metadata: { name: "demo-dev", namespace: "krci" },
    spec: { triggerType: "Manual", triggerTemplate: triggerTemplateName, cleanTemplate: cleanTemplateName },
  }) as unknown as Stage;

const renderField = (Field: React.FC, value: string) =>
  render(
    <TestProviders>
      <EditStageFormProvider stage={stage(value, value)} onSubmit={vi.fn()} onSubmitError={vi.fn()}>
        <Field />
      </EditStageFormProvider>
    </TestProviders>
  );

describe.each([
  { field: "DeployTemplate", Field: DeployTemplate, type: "deploy" as const },
  { field: "CleanTemplate", Field: CleanTemplate, type: "clean" as const },
])("$field pipeline graph button", ({ Field, type }) => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.watchedPipelineNames = [];
    mocks.existingPipelines = new Set();
  });

  it("opens the graph of the Pipeline that the TriggerTemplate runs, not of the TriggerTemplate", async () => {
    mocks.triggerTemplates = [triggerTemplate("deploy-with-approve", type, "deploy-with-promote-approval")];
    mocks.existingPipelines = new Set(["deploy-with-promote-approval"]);

    renderField(Field, "deploy-with-approve");
    await userEvent.click(await screen.findByRole("button", { name: "View pipeline diagram" }));

    expect(mocks.openDialog).toHaveBeenCalledWith({ pipelineName: "deploy-with-promote-approval" });
  });

  it("does not watch a Pipeline for a TriggerTemplate with a parameter reference", async () => {
    mocks.triggerTemplates = [triggerTemplate("dynamic", type, "$(tt.params.pipelineName)")];

    renderField(Field, "dynamic");

    expect(await screen.findByRole("button", { name: "View pipeline diagram" })).toBeDisabled();
    expect(mocks.watchedPipelineNames).not.toContain("$(tt.params.pipelineName)");
  });
});

import { describe, expect, test } from "vitest";
import { getStatusDisplay } from "./index";
import { getPipelineRunStatus, pipelineRunReason, tektonResultAnnotations } from "@my-project/shared";
import { STATUS_COLOR } from "@/k8s/constants/colors";
import { CircleSlash, CircleX, LoaderCircle, ShieldQuestion } from "lucide-react";
import type { PipelineRun } from "@my-project/shared";
import type { K8sResourceStatusDisplay } from "@/k8s/types";

const makeRun = (status: string, reason?: string, opts?: { archived?: boolean }): PipelineRun =>
  ({
    metadata: {
      name: "x",
      namespace: "ns",
      labels: {},
      annotations: opts?.archived ? { [tektonResultAnnotations.historySource]: "true" } : {},
    },
    spec: {},
    status: { conditions: [{ type: "Succeeded", status, reason }] },
  }) as unknown as PipelineRun;

const makeRunWithNoConditions = (): PipelineRun =>
  ({
    metadata: { name: "x", namespace: "ns", labels: {}, annotations: {} },
    spec: {},
    status: {},
  }) as unknown as PipelineRun;

const spinner = { component: LoaderCircle, color: STATUS_COLOR.IN_PROGRESS, isSpinning: true };

describe("getStatusDisplay", () => {
  test.each<[string, PipelineRun, K8sResourceStatusDisplay]>([
    ["live run with no conditions", makeRunWithNoConditions(), { ...spinner, label: "Running" }],
    [
      "Unknown status, PipelineRunPending reason",
      makeRun("Unknown", pipelineRunReason.pipelinerunpending),
      { ...spinner, label: "Pending" },
    ],
    [
      "live Unknown status, CancelledRunningFinally reason",
      makeRun("Unknown", pipelineRunReason.cancelledrunningfinally),
      { component: CircleSlash, color: STATUS_COLOR.CANCELLED, isSpinning: true, label: "Cancelling" },
    ],
    [
      "archived Unknown status with no reason",
      makeRun("Unknown", undefined, { archived: true }),
      { component: ShieldQuestion, color: STATUS_COLOR.UNKNOWN, label: "Unknown" },
    ],
    [
      "False status, PipelineRunTimeout reason",
      makeRun("False", pipelineRunReason.pipelineruntimeout),
      { component: CircleX, color: STATUS_COLOR.ERROR, label: "Timeout" },
    ],
  ])("%s", (_name, run, expected) => {
    expect(getStatusDisplay(getPipelineRunStatus(run))).toEqual(expected);
  });
});

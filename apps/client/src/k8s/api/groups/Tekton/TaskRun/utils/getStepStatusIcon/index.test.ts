import { describe, expect, test } from "vitest";
import { getStepStatusIcon } from "./index";
import { taskRunStepStatusReason } from "@my-project/shared";
import { STATUS_COLOR } from "@/k8s/constants/colors";
import { CircleCheck, CircleX, Clock, LoaderCircle, ShieldQuestion } from "lucide-react";
import type { TaskRunStepState } from "@my-project/shared";
import type { K8sResourceStatusIcon } from "@/k8s/types";

describe("getStepStatusIcon", () => {
  test.each<[string, object, K8sResourceStatusIcon]>([
    ["no state field", {}, { component: ShieldQuestion, color: STATUS_COLOR.UNKNOWN }],
    [
      "running",
      { running: { startedAt: "2024-01-01T00:00:00Z" } },
      { component: LoaderCircle, color: STATUS_COLOR.IN_PROGRESS, isSpinning: true },
    ],
    ["waiting", { waiting: { reason: "PodInitializing" } }, { component: Clock, color: STATUS_COLOR.UNKNOWN }],
    [
      "terminated, Completed reason",
      { terminated: { exitCode: 0, reason: taskRunStepStatusReason.Completed } },
      { component: CircleCheck, color: STATUS_COLOR.SUCCESS },
    ],
    [
      "terminated, any other reason",
      { terminated: { exitCode: 1, reason: "Error" } },
      { component: CircleX, color: STATUS_COLOR.ERROR },
    ],
  ])("%s", (_name, step, expected) => {
    expect(getStepStatusIcon(step as TaskRunStepState)).toEqual(expected);
  });
});

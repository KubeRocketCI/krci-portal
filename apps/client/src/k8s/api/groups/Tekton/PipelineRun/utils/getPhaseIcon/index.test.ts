import { describe, expect, test } from "vitest";
import { getPhaseIcon } from "./index";
import { pipelineRunPhase, type PipelineRunPhase } from "@my-project/shared";
import { STATUS_COLOR } from "@/k8s/constants/colors";
import { CircleCheck, CircleSlash, CircleX, LoaderCircle, ShieldQuestion } from "lucide-react";
import type { K8sResourceStatusIcon } from "@/k8s/types";

describe("getPhaseIcon", () => {
  test.each<[PipelineRunPhase, K8sResourceStatusIcon]>([
    [pipelineRunPhase["in-progress"], { component: LoaderCircle, color: STATUS_COLOR.IN_PROGRESS, isSpinning: true }],
    [pipelineRunPhase.cancelling, { component: CircleSlash, color: STATUS_COLOR.CANCELLED, isSpinning: true }],
    [pipelineRunPhase.cancelled, { component: CircleSlash, color: STATUS_COLOR.CANCELLED }],
    [pipelineRunPhase.succeeded, { component: CircleCheck, color: STATUS_COLOR.SUCCESS }],
    [pipelineRunPhase.failed, { component: CircleX, color: STATUS_COLOR.ERROR }],
    [pipelineRunPhase.unknown, { component: ShieldQuestion, color: STATUS_COLOR.UNKNOWN }],
  ])("maps phase %s", (phase, expected) => {
    expect(getPhaseIcon(phase)).toEqual(expected);
  });
});

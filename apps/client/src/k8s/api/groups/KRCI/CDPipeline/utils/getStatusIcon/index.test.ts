import { describe, expect, test } from "vitest";
import { getStatusIcon } from "./index";
import { cdPipelineStatus } from "@my-project/shared";
import { STATUS_COLOR } from "@/k8s/constants/colors";
import { CircleCheck, CircleX, LoaderCircle, ShieldQuestion } from "lucide-react";
import type { CDPipeline } from "@my-project/shared";

const unknown = { component: ShieldQuestion, color: STATUS_COLOR.UNKNOWN };
const created = { component: CircleCheck, color: STATUS_COLOR.SUCCESS };
const inProgress = { component: LoaderCircle, color: STATUS_COLOR.IN_PROGRESS, isSpinning: true };

describe("getStatusIcon", () => {
  test.each([
    [undefined, unknown],
    [cdPipelineStatus.created, created],
    [cdPipelineStatus.failed, { component: CircleX, color: STATUS_COLOR.ERROR }],
    [cdPipelineStatus.initialized, inProgress],
    [cdPipelineStatus.in_progress, inProgress],
    ["CREATED", created],
    ["unknown-status", unknown],
  ])("status %s", (status, expected) => {
    const cdPipeline = { status: { status } } as unknown as CDPipeline;

    expect(getStatusIcon(cdPipeline)).toEqual(expected);
  });
});

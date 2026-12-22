import { describe, expect, test } from "vitest";
import { getStatusIcon } from "./index";
import { stageStatus } from "@my-project/shared";
import { STATUS_COLOR } from "@/k8s/constants/colors";
import { CircleCheck, CircleX, LoaderCircle, ShieldQuestion } from "lucide-react";
import type { Stage } from "@my-project/shared";
import type { K8sResourceStatusIcon } from "@/k8s/types";

const success = { component: CircleCheck, color: STATUS_COLOR.SUCCESS };
const error = { component: CircleX, color: STATUS_COLOR.ERROR };
const inProgress = { component: LoaderCircle, color: STATUS_COLOR.IN_PROGRESS, isSpinning: true };
const unknown = { component: ShieldQuestion, color: STATUS_COLOR.UNKNOWN };

describe("getStatusIcon", () => {
  test.each<[string | undefined, K8sResourceStatusIcon]>([
    [undefined, unknown],
    [stageStatus.created, success],
    [stageStatus.failed, error],
    [stageStatus.initialized, inProgress],
    [stageStatus.in_progress, inProgress],
    ["CREATED", success],
    ["unknown-status", unknown],
  ])("maps status %s", (status, expected) => {
    const stage = { status: { status } } as unknown as Stage;

    expect(getStatusIcon(stage)).toEqual(expected);
  });
});

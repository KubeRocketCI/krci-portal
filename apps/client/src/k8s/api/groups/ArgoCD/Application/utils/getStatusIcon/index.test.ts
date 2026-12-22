import { describe, expect, test } from "vitest";
import { getStatusIcon } from "./index";
import { applicationHealthStatus } from "@my-project/shared";
import { STATUS_COLOR } from "@/k8s/constants/colors";
import { CirclePause, Ghost, Heart, HeartCrack, LoaderCircle, ShieldQuestion } from "lucide-react";
import type { Application } from "@my-project/shared";

const unknown = { component: ShieldQuestion, color: STATUS_COLOR.UNKNOWN };

describe("getStatusIcon", () => {
  test.each([
    [undefined, unknown],
    [applicationHealthStatus.healthy, { component: Heart, color: STATUS_COLOR.SUCCESS }],
    [
      applicationHealthStatus.progressing,
      { component: LoaderCircle, color: STATUS_COLOR.IN_PROGRESS, isSpinning: true },
    ],
    [applicationHealthStatus.degraded, { component: HeartCrack, color: STATUS_COLOR.ERROR }],
    [applicationHealthStatus.suspended, { component: CirclePause, color: STATUS_COLOR.SUSPENDED }],
    [applicationHealthStatus.missing, { component: Ghost, color: STATUS_COLOR.MISSING }],
    ["unknown-status", unknown],
  ])("health status %s", (status, expected) => {
    const application = { status: { health: { status } } } as unknown as Application;

    expect(getStatusIcon(application)).toEqual(expected);
  });
});

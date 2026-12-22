import { describe, expect, test } from "vitest";
import { Circle, CircleSlash, LoaderCircle } from "lucide-react";
import { STATUS_COLOR } from "@/k8s/constants/colors";
import { getStatusDisplay } from "./index";
import type { ClassifiableRun } from "@my-project/shared";
import type { K8sResourceStatusDisplay } from "@/k8s/types";

const run = (status: string, reason: string) => ({
  status: { conditions: [{ type: "Succeeded", status, reason }] },
});

const cancelled = { component: CircleSlash, color: STATUS_COLOR.CANCELLED, label: "Cancelled" };

describe("getStatusDisplay", () => {
  test.each<[string, ClassifiableRun | undefined, K8sResourceStatusDisplay]>([
    ["no run object", undefined, { component: Circle, color: STATUS_COLOR.UNKNOWN, label: "Not Started" }],
    [
      "run with no condition",
      {},
      { component: LoaderCircle, color: STATUS_COLOR.IN_PROGRESS, isSpinning: true, label: "Running" },
    ],
    ["TaskRunCancelled reason", run("False", "TaskRunCancelled"), cancelled],
    ["CustomRunCancelled reason", run("False", "CustomRunCancelled"), cancelled],
  ])("%s", (_name, input, expected) => {
    expect(getStatusDisplay(input)).toEqual(expected);
  });
});

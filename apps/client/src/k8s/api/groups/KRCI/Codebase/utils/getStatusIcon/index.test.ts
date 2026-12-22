import { describe, expect, test } from "vitest";
import { getStatusIcon } from "./index";
import { codebaseStatus } from "@my-project/shared";
import { STATUS_COLOR } from "@/k8s/constants/colors";
import { CircleCheck, CircleX, LoaderCircle, ShieldQuestion } from "lucide-react";
import type { Codebase } from "@my-project/shared";

const unknown = { component: ShieldQuestion, color: STATUS_COLOR.UNKNOWN };
const created = { component: CircleCheck, color: STATUS_COLOR.SUCCESS };
const inProgress = { component: LoaderCircle, color: STATUS_COLOR.IN_PROGRESS, isSpinning: true };

describe("getStatusIcon", () => {
  test.each([
    [undefined, unknown],
    [codebaseStatus.created, created],
    [codebaseStatus.failed, { component: CircleX, color: STATUS_COLOR.ERROR }],
    [codebaseStatus.initialized, inProgress],
    [codebaseStatus.in_progress, inProgress],
    ["CREATED", created],
    ["unknown-status", unknown],
  ])("status %s", (status, expected) => {
    const codebase = { status: { status } } as unknown as Codebase;

    expect(getStatusIcon(codebase)).toEqual(expected);
  });
});

import { describe, expect, test } from "vitest";
import { getStatusIcon } from "./index";
import { approvalTaskAction } from "@my-project/shared";
import { STATUS_COLOR } from "@/k8s/constants/colors";
import { CircleCheck, CircleSlash, CircleX, Clock, ShieldQuestion } from "lucide-react";
import type { ApprovalTask } from "@my-project/shared";

const unknown = { component: ShieldQuestion, color: STATUS_COLOR.UNKNOWN };

describe("getStatusIcon", () => {
  test.each([
    [undefined, unknown],
    [approvalTaskAction.Pending, { component: Clock, color: STATUS_COLOR.IN_PROGRESS }],
    [approvalTaskAction.Approved, { component: CircleCheck, color: STATUS_COLOR.SUCCESS }],
    [approvalTaskAction.Rejected, { component: CircleX, color: STATUS_COLOR.ERROR }],
    [approvalTaskAction.Canceled, { component: CircleSlash, color: STATUS_COLOR.SUSPENDED, isSpinning: true }],
    // The action match is case-sensitive.
    ["APPROVED", unknown],
    ["unknown-action", unknown],
  ])("action %s", (action, expected) => {
    const approvalTask = { spec: { action } } as unknown as ApprovalTask;

    expect(getStatusIcon(approvalTask)).toEqual(expected);
  });
});

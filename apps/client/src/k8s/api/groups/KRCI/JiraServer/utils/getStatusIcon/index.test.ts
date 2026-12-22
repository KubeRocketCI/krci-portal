import { describe, expect, test } from "vitest";
import { getJiraServerStatusIcon } from "./index";
import { jiraServerStatus } from "@my-project/shared";
import { STATUS_COLOR } from "@/k8s/constants/colors";
import { CircleCheck, CircleX, ShieldQuestion } from "lucide-react";
import type { JiraServer } from "@my-project/shared";

const unknown = { component: ShieldQuestion, color: STATUS_COLOR.UNKNOWN };

describe("getJiraServerStatusIcon", () => {
  test("returns unknown icon for undefined jiraServer", () => {
    expect(getJiraServerStatusIcon(undefined)).toEqual(unknown);
  });

  test.each([
    [jiraServerStatus.finished, { component: CircleCheck, color: STATUS_COLOR.SUCCESS }],
    [jiraServerStatus.error, { component: CircleX, color: STATUS_COLOR.ERROR }],
    ["unknown-status", unknown],
  ])("status %s", (status, expected) => {
    const jiraServer = { status: { status } } as unknown as JiraServer;

    expect(getJiraServerStatusIcon(jiraServer)).toEqual(expected);
  });
});

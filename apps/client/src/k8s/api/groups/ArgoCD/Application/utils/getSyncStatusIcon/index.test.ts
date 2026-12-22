import { describe, expect, test } from "vitest";
import { getSyncStatusIcon } from "./index";
import { applicationSyncStatus } from "@my-project/shared";
import { STATUS_COLOR } from "@/k8s/constants/colors";
import { CheckCircle, CircleArrowUp, LoaderCircle } from "lucide-react";
import type { Application } from "@my-project/shared";

const unknown = { component: LoaderCircle, color: STATUS_COLOR.UNKNOWN };

describe("getSyncStatusIcon", () => {
  test.each([
    [undefined, unknown],
    [applicationSyncStatus.synced, { component: CheckCircle, color: STATUS_COLOR.SUCCESS }],
    [applicationSyncStatus.outofsync, { component: CircleArrowUp, color: STATUS_COLOR.MISSING }],
    ["unknown-status", unknown],
  ])("sync status %s", (status, expected) => {
    const application = { status: { sync: { status } } } as unknown as Application;

    expect(getSyncStatusIcon(application)).toEqual(expected);
  });
});

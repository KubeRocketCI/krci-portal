import { describe, expect, test } from "vitest";
import { getGitLabCIPipelineStatusIcon, isGitLabCIPipelineActive, type GitLabCIStatusIcon } from "./getStatusIcon";
import { STATUS_COLOR } from "@/k8s/constants/colors";
import { Ban, CircleCheck, CirclePause, CircleX, Clock, LoaderCircle, ShieldQuestion, SkipForward } from "lucide-react";

const success = { component: CircleCheck, color: STATUS_COLOR.SUCCESS, title: "Success" };
const waiting = (title: string) => ({ component: Clock, color: STATUS_COLOR.IN_PROGRESS, title });
const canceled = { component: Ban, color: STATUS_COLOR.SUSPENDED, title: "Canceled" };
const unknown = (title: string) => ({ component: ShieldQuestion, color: STATUS_COLOR.UNKNOWN, title });

describe("getGitLabCIPipelineStatusIcon", () => {
  test.each<[string | undefined, GitLabCIStatusIcon]>([
    ["success", success],
    ["failed", { component: CircleX, color: STATUS_COLOR.ERROR, title: "Failed" }],
    ["running", { component: LoaderCircle, color: STATUS_COLOR.IN_PROGRESS, isSpinning: true, title: "Running" }],
    ["pending", waiting("Pending")],
    ["created", waiting("Created")],
    ["preparing", waiting("Preparing")],
    ["scheduled", waiting("Scheduled")],
    ["waiting_for_resource", waiting("Waiting For Resource")],
    ["canceled", canceled],
    ["cancelled", canceled],
    ["skipped", { component: SkipForward, color: STATUS_COLOR.SUSPENDED, title: "Skipped" }],
    ["manual", { component: CirclePause, color: STATUS_COLOR.MISSING, title: "Manual" }],
    [undefined, unknown("Unknown")],
    ["some_new_status", unknown("Some New Status")],
    ["SUCCESS", success],
  ])("maps status %s", (status, expected) => {
    expect(getGitLabCIPipelineStatusIcon(status)).toEqual(expected);
  });
});

describe("isGitLabCIPipelineActive", () => {
  test.each<[string | undefined, boolean]>([
    ["running", true],
    ["pending", true],
    ["created", true],
    ["preparing", true],
    ["scheduled", true],
    ["waiting_for_resource", true],
    ["success", false],
    ["failed", false],
    ["canceled", false],
    ["cancelled", false],
    ["skipped", false],
    ["manual", false],
    [undefined, false],
    ["some_new_status", false],
    ["RUNNING", true],
  ])("status %s is active: %s", (status, active) => {
    expect(isGitLabCIPipelineActive(status)).toBe(active);
  });
});

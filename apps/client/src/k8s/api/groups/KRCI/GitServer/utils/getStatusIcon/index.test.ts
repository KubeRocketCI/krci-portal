import { describe, expect, test } from "vitest";
import { getStatusIcon } from "./index";
import { STATUS_COLOR } from "@/k8s/constants/colors";
import { CircleCheck, CircleX } from "lucide-react";
import type { GitServer } from "@my-project/shared";

const error = { component: CircleX, color: STATUS_COLOR.ERROR };

describe("getStatusIcon", () => {
  test.each([
    [undefined, error],
    [true, { component: CircleCheck, color: STATUS_COLOR.SUCCESS }],
    [false, error],
  ])("connected %s", (connected, expected) => {
    const gitServer = { status: { connected } } as unknown as GitServer;

    expect(getStatusIcon(gitServer)).toEqual(expected);
  });
});

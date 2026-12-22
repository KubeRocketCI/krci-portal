import { describe, expect, test } from "vitest";
import { getIntegrationSecretStatusIcon, getClusterSecretStatusIcon } from "./index";
import { STATUS_COLOR } from "@/k8s/constants/colors";
import { CircleCheck, CircleX, ShieldQuestion } from "lucide-react";
import type { Secret } from "@my-project/shared";
import {
  SECRET_ANNOTATION_INTEGRATION_SECRET_CONNECTED,
  SECRET_ANNOTATION_CLUSTER_CONNECTED,
} from "@my-project/shared";
import type { K8sResourceStatusIcon } from "@/k8s/types";

const makeSecret = (annotation: string, connected: string | undefined): Secret =>
  (connected === undefined ? {} : { metadata: { annotations: { [annotation]: connected } } }) as unknown as Secret;

const cases: [string | undefined, K8sResourceStatusIcon][] = [
  ["true", { component: CircleCheck, color: STATUS_COLOR.SUCCESS }],
  ["false", { component: CircleX, color: STATUS_COLOR.ERROR }],
  ["unknown", { component: ShieldQuestion, color: STATUS_COLOR.UNKNOWN }],
  [undefined, { component: ShieldQuestion, color: STATUS_COLOR.UNKNOWN }],
];

describe("getIntegrationSecretStatusIcon", () => {
  test.each(cases)("maps connected %s", (connected, expected) => {
    const secret = makeSecret(SECRET_ANNOTATION_INTEGRATION_SECRET_CONNECTED, connected);

    expect(getIntegrationSecretStatusIcon(secret)).toEqual(expected);
  });
});

describe("getClusterSecretStatusIcon", () => {
  test.each(cases)("maps connected %s", (connected, expected) => {
    const secret = makeSecret(SECRET_ANNOTATION_CLUSTER_CONNECTED, connected);

    expect(getClusterSecretStatusIcon(secret)).toEqual(expected);
  });
});

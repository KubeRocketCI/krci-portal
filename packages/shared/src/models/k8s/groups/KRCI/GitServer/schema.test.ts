import { describe, expect, it } from "vitest";
import { gitServerDraftSchema } from "./schema.js";

const parseSpec = (spec: Record<string, unknown>) =>
  gitServerDraftSchema.safeParse({
    apiVersion: "v2.edp.epam.com/v1",
    kind: "GitServer",
    metadata: { name: "github" },
    spec: { gitHost: "github.com", gitProvider: "github", httpsPort: 443, ...spec },
  });

describe("GitServer schema", () => {
  it.each([
    { field: "secretRef", spec: { secretRef: { name: "ci-github" } } },
    { field: "nameSshKeySecret", spec: { nameSshKeySecret: "ci-github", gitUser: "git", sshPort: 22 } },
  ])("accepts a GitServer with $field and keeps the spec as given", ({ spec }) => {
    const result = parseSpec(spec);

    expect(result.success).toBe(true);
    expect(result.data?.spec).toEqual({ gitHost: "github.com", gitProvider: "github", httpsPort: 443, ...spec });
  });

  it.each([
    { case: "neither secretRef nor nameSshKeySecret", spec: {} },
    { case: "both secretRef and nameSshKeySecret", spec: { secretRef: { name: "a" }, nameSshKeySecret: "b" } },
    { case: "an empty secretRef name", spec: { secretRef: { name: "" } } },
    { case: "an empty nameSshKeySecret", spec: { nameSshKeySecret: "" } },
  ])("rejects $case", ({ spec }) => {
    expect(parseSpec(spec).success).toBe(false);
  });
});

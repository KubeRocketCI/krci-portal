import { describe, expect, it } from "vitest";
import type { Codebase } from "../../../Codebase/types.js";
import type { CodebaseBranch } from "../../types.js";
import { checkIsStaleBranch } from "./index.js";

const codebase = { spec: { defaultBranch: "main" } } as Codebase;

const branch = ({
  name = "feature",
  label,
  condition,
}: {
  name?: string;
  label?: string;
  condition?: "True" | "False" | "Unknown";
}): CodebaseBranch =>
  ({
    metadata: {
      name: `app-${name}`,
      labels: label === undefined ? {} : { "app.edp.epam.com/stale": label },
    },
    spec: { branchName: name, codebaseName: "app" },
    status: {
      status: "created",
      conditions: condition === undefined ? [] : [{ type: "Stale", status: condition }],
    },
  }) as unknown as CodebaseBranch;

describe("checkIsStaleBranch", () => {
  it("is true for the Stale condition True, with or without the label", () => {
    expect(checkIsStaleBranch(codebase, branch({ condition: "True" }))).toBe(true);
    expect(checkIsStaleBranch(codebase, branch({ condition: "True", label: "true" }))).toBe(true);
  });

  it("takes the condition over the label: a label left after the condition went False is not stale", () => {
    expect(checkIsStaleBranch(codebase, branch({ condition: "False", label: "true" }))).toBe(false);
    expect(checkIsStaleBranch(codebase, branch({ condition: "Unknown", label: "true" }))).toBe(false);
  });

  it("reads the label when the Branch has no Stale condition", () => {
    expect(checkIsStaleBranch(codebase, branch({ label: "true" }))).toBe(true);
    expect(checkIsStaleBranch(codebase, branch({ label: "false" }))).toBe(false);
    expect(checkIsStaleBranch(codebase, branch({}))).toBe(false);
  });

  it("is false for the default Branch of the Project, also with the mark", () => {
    expect(checkIsStaleBranch(codebase, branch({ name: "main", condition: "True", label: "true" }))).toBe(false);
  });

  it("is false for a Branch with no status", () => {
    const noStatus = { ...branch({}), status: undefined } as CodebaseBranch;

    expect(checkIsStaleBranch(codebase, noStatus)).toBe(false);
  });
});

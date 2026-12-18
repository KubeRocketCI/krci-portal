import { describe, expect, it, vi } from "vitest";
import { TRPCError } from "@trpc/server";
import type { ResourceLister } from "../../clients/k8s/index.js";
import { getProjectBranch } from "./lookup.js";

function branch(name: string, project: string, labelProject: string = project) {
  return {
    metadata: { name, namespace: "edp", labels: { "app.edp.epam.com/codebase": labelProject } },
    spec: { codebaseName: project, branchName: name.replace(`${project}-`, "") },
  };
}

function listerOf(items: unknown[], metadata: object = {}): ResourceLister {
  return { listResource: vi.fn().mockResolvedValue({ items, metadata }) } as unknown as ResourceLister;
}

async function failureOf(call: Promise<unknown>): Promise<TRPCError> {
  const error = await call.then(
    () => undefined,
    (thrown: unknown) => thrown
  );
  expect(error).toBeInstanceOf(TRPCError);
  return error as TRPCError;
}

describe("getProjectBranch", () => {
  it("finds the Branch by the name of its resource and lists by the Project label", async () => {
    const lister = listerOf([branch("my-app-main", "my-app"), branch("my-app-dev", "my-app")]);

    const found = await getProjectBranch(lister, "edp", "my-app", "my-app-dev");

    expect(found.metadata.name).toBe("my-app-dev");
    expect(lister.listResource).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "CodebaseBranch" }),
      "edp",
      "app.edp.epam.com/codebase=my-app"
    );
  });

  it("gives branch_not_found with the resource name when no Branch has it", async () => {
    const error = await failureOf(
      getProjectBranch(listerOf([branch("my-app-main", "my-app")]), "edp", "my-app", "gone")
    );

    expect(error.code).toBe("NOT_FOUND");
    expect(error.cause).toMatchObject({
      source: "validation",
      reason: "branch_not_found",
      params: { project: "my-app", branch: "gone" },
    });
  });

  it("gives branch_not_found for a Branch whose Project is another one than its label says", async () => {
    const foreign = branch("other-app-hotfix", "other-app", "my-app");

    const error = await failureOf(getProjectBranch(listerOf([foreign]), "edp", "my-app", "other-app-hotfix"));

    expect(error.cause).toMatchObject({ reason: "branch_not_found" });
  });

  it("gives list_truncated for a partial list", async () => {
    const lister = listerOf([branch("my-app-main", "my-app")], { continue: "token" });

    const error = await failureOf(getProjectBranch(lister, "edp", "my-app", "my-app-main"));

    expect(error.cause).toMatchObject({ reason: "list_truncated" });
  });
});

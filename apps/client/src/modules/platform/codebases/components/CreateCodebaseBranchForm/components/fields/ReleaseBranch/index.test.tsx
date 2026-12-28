import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useCreateCodebaseBranchForm } from "../../../providers/form/hooks";
import { CreateCodebaseBranchFormProvider } from "../../../providers/form/provider";
import { ReleaseBranch } from "./index";

const Version = () => {
  const form = useCreateCodebaseBranchForm();
  return (
    <form.Subscribe selector={(state) => state.values.version}>
      {(version) => <output>{version}</output>}
    </form.Subscribe>
  );
};

describe("ReleaseBranch", () => {
  it("puts the Git branch name back into the version when the switch goes off", async () => {
    render(
      <CreateCodebaseBranchFormProvider
        defaultValues={{
          release: false,
          branchName: "dev",
          releaseBranchVersionStart: "0.1.0",
          version: "0.1.0-dev-SNAPSHOT",
        }}
        validationContext={{ existingBranchNames: [] }}
        onSubmit={vi.fn()}
        onSubmitError={vi.fn()}
      >
        <ReleaseBranch defaultBranchVersion="0.1.0-SNAPSHOT" defaultBranchName="main" />
        <Version />
      </CreateCodebaseBranchFormProvider>
    );

    await userEvent.click(screen.getByRole("switch"));
    expect(screen.getByRole("status")).toHaveTextContent(/^0\.1\.0-RC$/);

    await userEvent.click(screen.getByRole("switch"));
    expect(screen.getByRole("status")).toHaveTextContent(/^0\.1\.0-dev-SNAPSHOT$/);
  });
});

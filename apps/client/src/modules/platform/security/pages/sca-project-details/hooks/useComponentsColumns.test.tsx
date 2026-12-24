import { render, screen } from "@testing-library/react";
import type { DependencyTrackComponent } from "@my-project/shared";
import { describe, expect, it } from "vitest";
import { useComponentsColumns } from "./useComponentsColumns";

function VersionCell({ version }: { version: string }) {
  const component = { version, repositoryMeta: { latestVersion: "2.0.0" } } as DependencyTrackComponent;
  return useComponentsColumns()
    .find(({ id }) => id === "version")!
    .data.render({ data: component } as never);
}

describe("useComponentsColumns, the version", () => {
  it("is outdated when the repository has a later one", () => {
    render(<VersionCell version="1.0.0" />);

    expect(screen.getByTitle(/Outdated component/)).toBeInTheDocument();
  });

  it("has no mark for a component with no version", () => {
    const { container } = render(<VersionCell version="" />);

    expect(container.querySelector("[title]")).toBeNull();
  });
});

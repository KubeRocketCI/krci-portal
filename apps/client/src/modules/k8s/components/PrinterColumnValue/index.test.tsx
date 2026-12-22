import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PrinterColumnValue } from "./index";

const item = {
  metadata: { name: "pr-1", creationTimestamp: "2026-05-15T10:00:00Z" },
  spec: { replicas: 3, paused: false },
  status: { phase: "Running", number: 42.7 },
};

describe("PrinterColumnValue", () => {
  it.each([
    ["string", "Running", "Running"],
    ["integer", 3, "3"],
    ["number", 42.7, "42.7"],
    ["boolean", true, "True"],
    ["boolean", false, "False"],
    ["boolean", "true", "True"],
    ["boolean", "false", "False"],
    ["boolean", "TRUE", "True"],
    ["boolean", "yes", "—"],
    // formatRelativeTime returns "-" (not the em-dash) for an unparseable timestamp
    ["date", "not-a-date", "-"],
  ] as const)("formats a %s value %j as %s", (type, value, expected) => {
    const typedItem = { ...item, status: { ...item.status, value } };
    render(<PrinterColumnValue item={typedItem as never} jsonPath=".status.value" type={type} />);
    expect(screen.getByText(expected)).toBeInTheDocument();
  });

  it.each([
    [".missing.field", "—"],
    // filter expressions are unsupported
    ['.status.conditions[?(@.type=="Ready")].status', "—"],
    [".metadata.labels['app']", "demo"],
    [".metadata.labels['missing']", "—"],
  ])("resolves JSONPath %s to %s", (jsonPath, expected) => {
    const labeledItem = { ...item, metadata: { ...item.metadata, labels: { app: "demo" } } };
    render(<PrinterColumnValue item={labeledItem as never} jsonPath={jsonPath} type="string" />);
    expect(screen.getByText(expected)).toBeInTheDocument();
  });

  it("returns null for creationTimestamp jsonPath (defense-in-depth)", () => {
    const { container } = render(
      <PrinterColumnValue item={item as never} jsonPath=".metadata.creationTimestamp" type="date" />
    );
    expect(container.firstChild).toBeNull();
  });

  it("renders a relative-time string for type=date with a valid ISO timestamp", () => {
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const itemWithDate = { ...item, status: { ...item.status, ts: oneHourAgo } };
    render(<PrinterColumnValue item={itemWithDate as never} jsonPath=".status.ts" type="date" />);
    // formatRelativeTime produces variants like "1h ago", "60m ago", etc. — match loosely.
    expect(screen.getByText(/ago|now|just/i)).toBeInTheDocument();
  });
});

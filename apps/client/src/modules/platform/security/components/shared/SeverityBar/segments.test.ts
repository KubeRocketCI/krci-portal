import { describe, expect, it } from "vitest";
import { TESTBED_COUNTS } from "../__fixtures__/severityCounts";
import { LABEL_FLOOR_PX } from "../StackedProgressBar/layout";
import { VERDICT_SWATCH_CLASS, severitySegments, verdictSegments } from "./segments";

/** The testbed counts with no High finding. */
const TESTBED = { ...TESTBED_COUNTS, High: 0 };

describe("severitySegments", () => {
  it("lists the five severities in order with the token fill and the label color on it", () => {
    const segments = severitySegments(TESTBED);

    expect(segments.map(({ label, value }) => [label, value])).toEqual([
      ["Critical", 3],
      ["High", 0],
      ["Medium", 4],
      ["Low", 1],
      ["Info", 21],
    ]);
    expect(segments[0]).toMatchObject({
      fillClassName: "bg-severity-critical",
      labelClassName: "text-severity-critical-foreground",
    });
  });

  it("gives Critical and High the floor of a tall labelled bar, and the others none", () => {
    expect(severitySegments(TESTBED).map((segment) => segment.minWidth)).toEqual([
      LABEL_FLOOR_PX,
      LABEL_FLOOR_PX,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("keeps a subset in its order and links only the parts that have a value", () => {
    const segments = severitySegments(TESTBED, {
      only: ["Critical", "High"],
      linkFor: (severity) => ({
        href: `https://example.test/${severity}`,
        linkLabel: "vulnerabilities in this Environment",
      }),
    });

    expect(segments.map((segment) => segment.label)).toEqual(["Critical", "High"]);
    expect(segments[0].link).toEqual({
      href: "https://example.test/Critical",
      linkLabel: "vulnerabilities in this Environment",
    });
    expect(segments[1].link).toBeUndefined();
  });
});

describe("verdictSegments", () => {
  it("draws the entities per verdict, the five severities then Clean, and leaves No scan data and Not running out", () => {
    const segments = verdictSegments({
      Critical: 1,
      High: 2,
      Medium: 0,
      Low: 0,
      Info: 0,
      Clean: 3,
      "No scan data": 2,
      "Not running": 1,
    });

    expect(segments.map(({ label, value }) => `${label} ${value}`)).toEqual([
      "Critical 1",
      "High 2",
      "Medium 0",
      "Low 0",
      "Info 0",
      "Clean 3",
    ]);
    expect(segments.at(-1)?.fillClassName).toBe("bg-border");
  });

  it("outlines the swatches of Clean and of the states outside the bar", () => {
    expect(VERDICT_SWATCH_CLASS.Clean).toBe("bg-border border border-muted-foreground");
    expect(VERDICT_SWATCH_CLASS["No scan data"]).toBe("border border-dashed border-muted-foreground/60 bg-transparent");
    expect(VERDICT_SWATCH_CLASS["Not running"]).toBe("border border-muted-foreground bg-transparent");
    expect(VERDICT_SWATCH_CLASS.High).toBe("bg-severity-high");
  });
});

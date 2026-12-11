import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CLEAN_BADGE_CLASSES,
  cvssSeverity,
  DEPENDENCY_TRACK_SEVERITIES,
  getCvssScoreColorClass,
  getSeverityBadgeClasses,
  getSeverityFillClasses,
  SEVERITY_BADGE_CLASSES,
  SEVERITY_COLORS,
  SEVERITY_FILL_CLASSES,
} from "./severity";

const tokenClasses = (name: string) => ({
  bg: `bg-severity-${name}-soft`,
  text: `text-severity-${name}-soft-foreground`,
  border: `border-severity-${name}-soft-border`,
  combined: `bg-severity-${name}-soft text-severity-${name}-soft-foreground`,
});

describe("getSeverityBadgeClasses", () => {
  it.each([
    ["CRITICAL", "critical"],
    ["HIGH", "high"],
    ["MEDIUM", "medium"],
    ["LOW", "low"],
    ["INFO", "info"],
    ["UNKNOWN", "info"],
    ["UNASSIGNED", "info"],
    ["critical", "critical"],
    ["High", "high"],
    ["Negligible", "info"],
    [undefined, "info"],
  ])("gives %s the tinted chip tokens of %s", (severity, token) => {
    expect(getSeverityBadgeClasses(severity)).toEqual(tokenClasses(token));
  });
});

describe("getSeverityFillClasses", () => {
  it.each([
    ["CRITICAL", "critical"],
    ["HIGH", "high"],
    ["MEDIUM", "medium"],
    ["LOW", "low"],
    ["INFO", "info"],
    ["UNKNOWN", "info"],
    ["UNASSIGNED", "info"],
    ["critical", "critical"],
    ["High", "high"],
    ["Negligible", "info"],
    [undefined, "info"],
  ])("gives %s the fill of %s and the label color printed on it", (severity, token) => {
    expect(getSeverityFillClasses(severity)).toEqual({
      fill: `bg-severity-${token}`,
      onFill: `text-severity-${token}-foreground`,
    });
  });
});

describe("SEVERITY_COLORS", () => {
  it.each(Object.entries(SEVERITY_COLORS))(
    "gives %s the token of its fill class, so a chart line and a bar block of one severity match in each theme",
    (severity, color) => {
      expect(color).toBe(`var(--${getSeverityFillClasses(severity).fill.replace(/^bg-/, "")})`);
    }
  );
});

describe("DEPENDENCY_TRACK_SEVERITIES", () => {
  it("lists the five DependencyTrack counts in severity order, each with its fill token, Unassigned with Info's", () => {
    expect(DEPENDENCY_TRACK_SEVERITIES.map(({ key, label, color }) => [key, label, color])).toEqual([
      ["critical", "Critical", "var(--severity-critical)"],
      ["high", "High", "var(--severity-high)"],
      ["medium", "Medium", "var(--severity-medium)"],
      ["low", "Low", "var(--severity-low)"],
      ["unassigned", "Unassigned", "var(--severity-info)"],
    ]);
  });
});

describe("cvssSeverity", () => {
  it.each([
    [10, "CRITICAL"],
    [9.8, "CRITICAL"],
    [9.5, "CRITICAL"],
    [9, "CRITICAL"],
    [8.99, "HIGH"],
    [8.9, "HIGH"],
    [8, "HIGH"],
    [7.5, "HIGH"],
    [7, "HIGH"],
    [6.99, "MEDIUM"],
    [6.9, "MEDIUM"],
    [6, "MEDIUM"],
    [5.5, "MEDIUM"],
    [5, "MEDIUM"],
    [4, "MEDIUM"],
    [3.99, "LOW"],
    [3.9, "LOW"],
    [3, "LOW"],
    [2.3, "LOW"],
    [2, "LOW"],
    [1, "LOW"],
    [0.1, "LOW"],
    [0.01, "LOW"],
    [0.001, "LOW"],
    [0, undefined],
    [-1, undefined],
    [Number.NaN, undefined],
    [undefined, undefined],
    [null, undefined],
  ])("rates a CVSS 3.x score of %s as %s", (score, level) => {
    expect(cvssSeverity(score)).toBe(level);
  });
});

describe("getCvssScoreColorClass", () => {
  it.each([
    [9.8, "text-severity-critical-soft-foreground"],
    [7.5, "text-severity-high-soft-foreground"],
    [5.5, "text-severity-medium-soft-foreground"],
    [2.3, "text-severity-low-soft-foreground"],
    [0, "text-severity-info-soft-foreground"],
    [undefined, "text-severity-info-soft-foreground"],
  ])("prints a score of %s in %s, the text of the tinted chips", (score, className) => {
    expect(getCvssScoreColorClass(score)).toBe(className);
  });
});

const css = readFileSync(join(__dirname, "..", "..", "..", "..", "tailwind.css"), "utf8");

const lines = css.split(/\r?\n/).map((line) => line.trim());
const darkAt = lines.indexOf(".dark {");
const declarations = (property: string, scope = lines) => scope.filter((line) => line.startsWith(`${property}:`));

/** The token behind a utility class is mapped in `@theme inline` and defined once in `:root` and once in `.dark`. */
function expectTokenDefined(className: string) {
  const token = className.replace(/^(?:bg|text|border)-/, "");

  expect(declarations(`--color-${token}`)).toEqual([`--color-${token}: var(--${token});`]);
  expect(declarations(`--${token}`, lines.slice(0, darkAt))).toHaveLength(1);
  expect(declarations(`--${token}`, lines.slice(darkAt))).toHaveLength(1);
}

describe("chip class names", () => {
  const classNames = [
    ...new Set(
      [...Object.values(SEVERITY_BADGE_CLASSES), CLEAN_BADGE_CLASSES].flatMap(({ bg, text, border }) => [
        bg,
        text,
        border,
      ])
    ),
  ];

  it.each(classNames)(
    "%s is a severity token class: no dark: variant and no Tailwind palette class, because the tokens switch with the theme",
    (name) => {
      expect(name).toMatch(/^(?:bg|text|border)-severity-[a-z]+-soft(?:-foreground|-border)?$/);
    }
  );

  it.each(classNames)("%s is mapped in @theme inline and defined once in :root and once in .dark", (name) => {
    expectTokenDefined(name);
  });
});

describe("fill class names", () => {
  const classNames = [...new Set(Object.values(SEVERITY_FILL_CLASSES).flatMap(({ fill, onFill }) => [fill, onFill]))];

  it.each(classNames)("%s is a severity token class with no dark: variant", (name) => {
    expect(name).toMatch(/^(?:bg|text)-severity-[a-z]+(?:-foreground)?$/);
  });

  it.each(classNames)("%s is mapped in @theme inline and defined once in :root and once in .dark", (name) => {
    expectTokenDefined(name);
  });
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CLEAN_BADGE_CLASSES,
  getSeverityBadgeClasses,
  getSeverityFillClasses,
  SEVERITY_BADGE_CLASSES,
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

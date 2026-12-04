import { describe, expect, it } from "vitest";
import { defaultParseSearch } from "@tanstack/react-router";
import { getNonDefaultFilterValues, readUrlFilterValue } from "./utils";

const defaults = { search: "", status: "all", codebases: [] as string[], flag: false };

describe("getNonDefaultFilterValues", () => {
  it("returns an empty object for default values", () => {
    expect(getNonDefaultFilterValues(defaults, defaults)).toEqual({});
  });

  it("keeps non-empty arrays, changed strings and changed scalars", () => {
    expect(
      getNonDefaultFilterValues({ search: "x", status: "failed", codebases: ["a", "b"], flag: true }, defaults)
    ).toEqual({ search: "x", status: "failed", codebases: ["a", "b"], flag: true });
  });

  it("treats an empty array and an empty string as default", () => {
    expect(getNonDefaultFilterValues({ ...defaults, status: "", codebases: [] }, defaults)).toEqual({});
  });

  it("ignores keys outside filterKeys and missing keys", () => {
    expect(getNonDefaultFilterValues({ search: "x", status: "failed" }, defaults, ["status"])).toEqual({
      status: "failed",
    });
  });
});

describe("readUrlFilterValue", () => {
  const parse = (text: string): unknown =>
    (defaultParseSearch(`?${new URLSearchParams({ x: text })}`) as Record<string, unknown>).x;

  it.each([
    ["go", "go"],
    ["007", "007"],
    ['"17"', "17"],
    ["17", "17"],
    ["1e3", "1000"],
    ["true", "true"],
    ["null", "null"],
    ['{"a":1}', '{"a":1}'],
    ['["a"]', '["a"]'],
  ])("reads the URL text %s as %j for a string default", (text, expected) => {
    expect(readUrlFilterValue(parse(text), "all")).toBe(expected);
  });

  it.each([
    ['["a","b"]', ["a", "b"]],
    ['["a",1,false]', ["a", "1", "false"]],
    ['["a",{"b":1},null,["c"]]', ["a"]],
    ["a", ["a"]],
    ["17", ["17"]],
    ["null", ["null"]],
  ])("reads the URL text %s as %j for an array default", (text, expected) => {
    expect(readUrlFilterValue(parse(text), [])).toEqual(expected);
  });

  it.each([
    ["true", true],
    ['"true"', undefined],
    ["1", undefined],
  ])("reads the URL text %s as %j for a boolean default", (text, expected) => {
    expect(readUrlFilterValue(parse(text), false)).toBe(expected);
  });

  it("keeps the default for a missing or empty param", () => {
    expect(readUrlFilterValue(undefined, "all")).toBeUndefined();
    expect(readUrlFilterValue(parse(""), "all")).toBeUndefined();
    expect(readUrlFilterValue(parse(""), [])).toBeUndefined();
  });
});

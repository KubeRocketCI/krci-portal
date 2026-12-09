import { describe, expect, it } from "vitest";
import { plural, pluralNoun } from ".";

describe("plural", () => {
  it("adds an s to the noun of any count but one", () => {
    expect(plural(1, "scan")).toBe("1 scan");
    expect(plural(0, "scan")).toBe("0 scans");
    expect(plural(3, "namespace")).toBe("3 namespaces");
  });
});

describe("pluralNoun", () => {
  it("gives the noun alone, for wording that puts a word between the count and the noun", () => {
    expect(pluralNoun(1, "secret")).toBe("secret");
    expect(pluralNoun(0, "secret")).toBe("secrets");
    expect(pluralNoun(500, "secret")).toBe("secrets");
  });
});

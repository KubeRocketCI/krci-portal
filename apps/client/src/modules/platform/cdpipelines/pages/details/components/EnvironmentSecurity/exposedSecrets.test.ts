import { NO_FINDING_COUNTS as NONE } from "@my-project/shared";
import { describe, expect, it } from "vitest";
import { severityCounts } from "@/modules/platform/security/components/shared/__fixtures__/severityCounts";
import { secretsFigure } from "./exposedSecrets";

const SECRETS = severityCounts({ Critical: 1, High: 2, Medium: 3 });

describe("secretsFigure", () => {
  it("totals the exposed secrets of every severity, which the hover's line splits", () => {
    expect(secretsFigure({ secrets: SECRETS })).toEqual({
      count: 6,
      suffix: "",
      text: "6",
      name: "Exposed secrets: 6",
    });
  });

  it("reads a total given without a split", () => {
    expect(secretsFigure({ secretsTotal: 12 })).toEqual({
      count: 12,
      suffix: "",
      text: "12",
      name: "Exposed secrets: 12",
    });
  });

  it("prints 0 for a scan that found none, and for an answer that leaves the secrets out", () => {
    expect(secretsFigure({ secrets: NONE })).toEqual({ count: 0, suffix: "", text: "0", name: "Exposed secrets: 0" });
    expect(secretsFigure({})).toEqual({ count: 0, suffix: "", text: "0", name: "Exposed secrets: 0" });
  });

  it("marks a list cut at its limit with a plus, kept apart from the count", () => {
    expect(secretsFigure({ secrets: SECRETS, secretsTruncated: true })).toEqual({
      count: 6,
      suffix: "+",
      text: "6+",
      name: "Exposed secrets: 6+",
    });
  });

  it("never puts the plus on a zero", () => {
    expect(secretsFigure({ secrets: NONE, secretsTruncated: true })).toMatchObject({ count: 0, suffix: "", text: "0" });
  });

  it("prints a dash, never 0, where secrets were not scanned, and says so in the name", () => {
    expect(secretsFigure({ secrets: null })).toEqual({
      count: null,
      suffix: "",
      text: "—",
      name: "Exposed secrets: no scan data",
    });
    expect(secretsFigure({ secrets: null, secretsTruncated: true })).toMatchObject({ count: null, text: "—" });
  });
});

import { describe, expect, it } from "vitest";
import { ALL } from "../FindingFilter/types";
import { selectionOfValues, valuesOfSelection } from "./selection";

describe("the selection of the tiles and the values of the filter form", () => {
  it("reads no selection from the defaults: the severity of every value and no scan", () => {
    expect(selectionOfValues({ severity: ALL, scanner: "" })).toEqual({ severity: undefined, scanner: undefined });
  });

  it("reads the severity and the scan of the form", () => {
    expect(selectionOfValues({ severity: "High", scanner: "Trivy Scan" })).toEqual({
      severity: "High",
      scanner: "Trivy Scan",
    });
  });

  it("writes the severity and the scan of a press, and the defaults for a cleared selection", () => {
    expect(valuesOfSelection({ severity: "Low", scanner: "Anchore Grype" })).toEqual({
      severity: "Low",
      scanner: "Anchore Grype",
    });
    expect(valuesOfSelection({ severity: "Low" })).toEqual({ severity: "Low", scanner: "" });
    expect(valuesOfSelection({})).toEqual({ severity: ALL, scanner: "" });
  });
});

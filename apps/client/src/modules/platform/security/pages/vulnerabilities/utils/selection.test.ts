import { describe, expect, it } from "vitest";
import { ALL } from "@/modules/platform/security/components/defectdojo/FindingFilter/types";
import { scannerOfPart, selectionOfValues, valuesOfSelection } from "./selection";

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

describe("scannerOfPart: the scan a tile of a block narrows the list to", () => {
  it("is the scan of an Image part, and none for a part of another level", () => {
    expect(scannerOfPart({ scanType: "Anchore Grype" })).toBe("Anchore Grype");
    expect(scannerOfPart({ scanType: "Trivy Scan" })).toBe("Trivy Scan");
    expect(scannerOfPart({ scanType: "Trivy Operator Scan" })).toBeUndefined();
    expect(scannerOfPart({ scanType: "Semgrep JSON Report" })).toBeUndefined();
  });
});

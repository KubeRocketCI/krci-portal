import { describe, expect, it } from "vitest";
import { scannerOfPart } from "./selection";

describe("scannerOfPart: the scan a tile of a block narrows the list to", () => {
  it("is the scan of an Image part, and none for a part of another level", () => {
    expect(scannerOfPart({ scanType: "Anchore Grype" })).toBe("Anchore Grype");
    expect(scannerOfPart({ scanType: "Trivy Scan" })).toBe("Trivy Scan");
    expect(scannerOfPart({ scanType: "Trivy Operator Scan" })).toBeUndefined();
    expect(scannerOfPart({ scanType: "Semgrep JSON Report" })).toBeUndefined();
  });
});

import { describe, expect, it } from "vitest";
import { NO_FINDING_COUNTS } from "@my-project/shared";
import {
  allLinkText,
  attentionRest,
  blockName,
  cleanFigureTooltip,
  defectDojoScanLabel,
  exposedSecretsFigure,
  headerCaption,
  listName,
  noMatchText,
  noScanFigure,
  projectRowName,
  rowFigures,
  subGroupName,
  triagedStateNote,
} from "./copy";

describe("the words of the Findings Overview", () => {
  it("name a block by its Level and scope, and print a tool once, in its header or the header of its sub-group", () => {
    expect(blockName("code")).toBe("Code · default branch of each project");
    expect(headerCaption("code")).toBe("default branch of each project");
    expect(headerCaption("runtime", "Trivy Operator Scan")).toBe(
      "Trivy Operator Scan · all containers of each namespace"
    );
    expect(subGroupName("image", "Trivy Scan")).toBe("Image · Trivy Scan · default branch of each project");
    expect(listName("image")).toBe("Projects that need attention, Image");
    expect(listName("runtime")).toBe("Namespaces that need attention, Runtime");
  });

  it("say after K how many entities are in view, with the verb of one", () => {
    expect(attentionRest(0, 2, "code")).toBe("of 2 projects need attention");
    expect(attentionRest(1, 2, "image")).toBe("of 2 projects needs attention");
    expect(attentionRest(7, 8, "runtime")).toBe("of 8 namespaces need attention");
  });

  it("print the figures of a summary and of the Clean figure", () => {
    expect(noScanFigure(1, "runtime")).toBe("1 namespace with no scan data");
    expect(noScanFigure(2, "code")).toBe("2 projects with no scan data");
    expect(exposedSecretsFigure(1, false)).toBe("1 exposed secret");
    expect(exposedSecretsFigure(2, false)).toBe("2 exposed secrets");
    expect(exposedSecretsFigure(500, true)).toBe("500+ exposed secrets");
    expect(cleanFigureTooltip("Dec 1, 2026")).toBe("No active findings. Last upload Dec 1, 2026.");
  });

  it("open a tab with no number, and name links and rows by what they print, with no scanner", () => {
    expect(allLinkText("code")).toBe("All projects");
    expect(allLinkText("runtime")).toBe("All namespaces");
    expect(noMatchText("image")).toBe("No project matches the filters.");
    expect(noMatchText("runtime")).toBe("No namespace matches the filters.");
    expect(projectRowName("test-go-app", "Critical 1, High 2", "main")).toBe("test-go-app: Critical 1, High 2 on main");
    expect(projectRowName("test-go-app", "High 3", "main", "busybox")).toBe("test-go-app busybox: High 3 on main");
    expect(rowFigures("Trivy Scan", { ...NO_FINDING_COUNTS, Critical: 1, High: 2, Low: 4 })).toBe("Critical 1, High 2");
    expect(rowFigures("Gitleaks Scan", { ...NO_FINDING_COUNTS, High: 1 })).toBe("1 secret");
    expect(defectDojoScanLabel("image", "test-go-app")).toBe("DefectDojo: Image scan of test-go-app");
  });

  it("say what a state other than Active shows", () => {
    expect(triagedStateNote("mitigated")).toBe(
      "Verdicts and attention cover active findings only. The counts below show mitigated findings."
    );
    expect(triagedStateNote("falsePositive")).toBe(
      "Verdicts and attention cover active findings only. The counts below show false positive findings."
    );
  });
});

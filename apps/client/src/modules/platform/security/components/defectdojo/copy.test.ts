import { describe, expect, it } from "vitest";
import { TRIAGED_RUNTIME_SCAN_LIMIT } from "@my-project/shared";
import { levelCaption, noScanSentence, projectFindingsLabel, secretsLabel, secretsWords } from "./copy";

describe("noScanSentence", () => {
  it.each([
    ["code", "this project", "The CI security scan has not reported Code findings for this project."],
    ["image", "this project", "The CI security scan has not reported Image findings for this project."],
    ["runtime", "this project", "The security operator has not reported Runtime findings for this project."],
    ["code", "this Environment", "The CI security scan has not reported Code findings for this Environment."],
    ["image", "this Environment", "The CI security scan has not reported Image findings for this Environment."],
    ["runtime", "this Environment", "The security operator has not reported Runtime findings for this Environment."],
  ] as const)("names the producer of %s and the subject %s", (level, subject, sentence) => {
    expect(noScanSentence(level, subject)).toBe(sentence);
  });
});

describe("levelCaption", () => {
  it("starts with the level word and joins what the verdict covers with middle dots", () => {
    expect(levelCaption("runtime", "all containers of this Environment")).toBe(
      "Runtime · all containers of this Environment"
    );
    expect(levelCaption("image", "Trivy Scan", "default branch of each project")).toBe(
      "Image · Trivy Scan · default branch of each project"
    );
    expect(levelCaption("code")).toBe("Code");
  });
});

describe("secretsLabel", () => {
  it("counts one secret, several, and the ones past the read limit", () => {
    expect(secretsLabel(1)).toBe("1 secret");
    expect(secretsLabel(2)).toBe("2 secrets");
    expect(secretsLabel(TRIAGED_RUNTIME_SCAN_LIMIT, true)).toBe(`${TRIAGED_RUNTIME_SCAN_LIMIT}+ secrets`);
  });

  it("builds on the words a compact chip and its name take apart", () => {
    expect(secretsWords(1)).toEqual({ plus: "", noun: "secret" });
    expect(secretsWords(TRIAGED_RUNTIME_SCAN_LIMIT, true)).toEqual({ plus: "+", noun: "secrets" });
  });
});

describe("projectFindingsLabel", () => {
  it("names the project, and the Environment the link opens the tab on", () => {
    expect(projectFindingsLabel("test-go-app")).toBe("security findings of test-go-app");
    expect(projectFindingsLabel("test-go-app", null)).toBe("security findings of test-go-app");
    expect(projectFindingsLabel("test-go-app", { cdPipeline: "demo", stage: "dev" })).toBe(
      "security findings of test-go-app in demo / dev"
    );
  });
});

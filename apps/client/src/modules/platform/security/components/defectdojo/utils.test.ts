import {
  FINDING_SEARCH_MAX_LENGTH,
  platformFindingsListSchema,
  scanFindingsSchema,
  type ScanFinding,
  type ScanFindings,
} from "@my-project/shared";
import tabFixture from "@/modules/platform/codebases/pages/details/components/SecurityFindingsTab/__fixtures__/testbed.json";
import listFixture from "@/modules/platform/security/pages/vulnerabilities/__fixtures__/testbed.json";
import { describe, expect, it } from "vitest";
import { NO_VALUE } from "./constants";
import {
  environmentLabel,
  findingsFailed,
  formatFix,
  formatLocation,
  formatScanTime,
  formatUploadDate,
  getFindingStates,
  isLinkableVulnerabilityId,
  ruleLabel,
  uploadDate,
} from "./utils";

function finding(overrides: Partial<ScanFinding> = {}): ScanFinding {
  return {
    title: "A finding",
    severity: "High",
    active: true,
    mitigated: false,
    falsePositive: false,
    outOfScope: false,
    riskAccepted: false,
    underReview: false,
    date: null,
    componentName: null,
    componentVersion: null,
    vulnerabilityIds: [],
    filePath: null,
    line: null,
    fixAvailable: null,
    fixVersion: null,
    url: "https://defectdojo.example.test/finding/1",
    ...overrides,
  };
}

describe("formatFix", () => {
  it.each([
    [
      "names the version when the scanner fills it",
      { fixAvailable: true, fixVersion: "3.1.4" },
      "Fix available: 3.1.4",
    ],
    [
      "says a fix is available when the scanner fills no version",
      { fixAvailable: true, fixVersion: null },
      "Fix available",
    ],
    ["says there is no fix when the scanner says so", { fixAvailable: false, fixVersion: null }, "No fix"],
    ["says nothing when the scanner does not say", { fixAvailable: null, fixVersion: null }, NO_VALUE],
  ])("%s", (_, fix, expected) => {
    expect(formatFix(finding(fix))).toBe(expected);
  });

  it("names the fix version even when the scanner leaves fix availability open", () => {
    expect(formatFix(finding({ fixAvailable: null, fixVersion: "2.0.0" }))).toBe("Fix available: 2.0.0");
  });
});

describe("getFindingStates", () => {
  it("is empty for an active finding", () => {
    expect(getFindingStates(finding())).toEqual([]);
  });

  it("lists every triage state of a finding, in display order", () => {
    expect(
      getFindingStates(
        finding({
          active: false,
          falsePositive: true,
          outOfScope: true,
          riskAccepted: true,
          mitigated: true,
          underReview: true,
        })
      )
    ).toEqual(["False positive", "Out of scope", "Risk accepted", "Under review"]);
  });

  it("names a fixed finding Mitigated, not a false positive or out of scope one that DefectDojo marks mitigated too", () => {
    expect(getFindingStates(finding({ active: false, mitigated: true }))).toEqual(["Mitigated"]);
    expect(getFindingStates(finding({ active: false, mitigated: true, falsePositive: true }))).toEqual([
      "False positive",
    ]);
    expect(getFindingStates(finding({ active: false, mitigated: true, outOfScope: true }))).toEqual(["Out of scope"]);
  });
});

describe("formatLocation", () => {
  it.each([
    ["the file and the line", { filePath: "cmd/main.go", line: 42 }, "cmd/main.go:42"],
    ["the file alone when the scanner gives no line", { filePath: "config/app.env", line: null }, "config/app.env"],
    ["a dash when the finding has no file", { filePath: null, line: null }, NO_VALUE],
  ])("is %s", (_, place, expected) => {
    expect(formatLocation(finding(place))).toBe(expected);
  });
});

describe("ruleLabel", () => {
  it.each([
    [
      "the file after the word in",
      "Secret Detected in /app/fixture-0.env - Fixture Secret 2-0",
      "/app/fixture-0.env",
      "Secret Detected - Fixture Secret 2-0",
    ],
    [
      "the file after the words Found in",
      "Hard Coded Generic API Key Found in config/app.env",
      "config/app.env",
      "Hard Coded Generic API Key",
    ],
    ["the file with no word before it", "Hard Coded Key config/app.env", "config/app.env", "Hard Coded Key"],
    ["a file with characters a pattern reads", "Secret in src/a+b(1).env", "src/a+b(1).env", "Secret"],
  ])("takes out %s and closes the gap", (_, title, filePath, expected) => {
    expect(ruleLabel({ title, filePath })).toBe(expected);
  });

  it("keeps a title whose path only starts with the file: the file is a whole path", () => {
    const title = "Secret in /app/x.env.bak - Id";

    expect(ruleLabel({ title, filePath: "/app/x.env" })).toBe(title);
  });

  it("keeps a title that does not hold the file: the id of a rule", () => {
    const title = "go.lang.security.audit.net.use-tls.use-tls";

    expect(ruleLabel({ title, filePath: "main.go" })).toBe(title);
  });

  it("keeps a title when the finding has no file", () => {
    expect(ruleLabel({ title: "Secret Detected in /app/x.env", filePath: null })).toBe("Secret Detected in /app/x.env");
  });

  it("takes out the word in only when it stands alone: a word that ends in in stays whole", () => {
    expect(ruleLabel({ title: "Login /app/x.env failed", filePath: "/app/x.env" })).toBe("Login failed");
  });

  it("keeps the whole title when the file is all of it: a finding keeps its name", () => {
    expect(ruleLabel({ title: "/app/x.env", filePath: "/app/x.env" })).toBe("/app/x.env");
  });

  it("is written in the case the title has: it takes out the file as written, nothing else", () => {
    expect(ruleLabel({ title: "Secret in /APP/X.env", filePath: "/app/x.env" })).toBe("Secret in /APP/X.env");
  });
});

describe("formatScanTime", () => {
  it("formats the date of an upload", () => {
    expect(formatScanTime("2026-11-23T10:09:17.796534Z")).toContain("2026");
  });

  it.each([null, "", "not a date"])("is a dash for %j", (value) => {
    expect(formatScanTime(value)).toBe(NO_VALUE);
  });
});

describe("formatUploadDate", () => {
  it("prints the date of an upload without its time, in the browser's locale: 'Dec 1, 2026' in en-US", () => {
    const upload = "2026-12-01T10:52:00Z";

    // The test locale is en-US; the day depends on the zone, so the shape is pinned: month, day, year.
    expect(formatUploadDate(upload)).toMatch(/^[A-Z][a-z]{2} \d{1,2}, 2026$/);
    expect(formatScanTime(upload)).toMatch(/\d:\d\d/);
  });

  it.each([null, undefined, "", "not a date"])("is a dash for %j, where uploadDate has none", (value) => {
    expect(formatUploadDate(value)).toBe(NO_VALUE);
    expect(uploadDate(value)).toBeNull();
  });

  it("is the date uploadDate gives where there is one", () => {
    expect(formatUploadDate("2026-12-01T10:52:00Z")).toBe(uploadDate("2026-12-01T10:52:00Z"));
  });
});

const PAGE: ScanFindings = { state: "data", total: 0, findings: [] };

describe("findingsFailed", () => {
  it("is true when the request failed and no page is on screen", () => {
    expect(findingsFailed({ data: undefined, isError: true })).toBe(true);
  });

  it("is false while the first page is still loading", () => {
    expect(findingsFailed({ data: undefined, isError: false })).toBe(false);
  });

  it.each<[string, ScanFindings]>([
    ["unreachable", { state: "unreachable" }],
    ["notConfigured", { state: "notConfigured" }],
  ])("is true when DefectDojo answered %s, whether or not the request failed", (_, data) => {
    expect(findingsFailed({ data, isError: false })).toBe(true);
    expect(findingsFailed({ data, isError: true })).toBe(true);
  });

  it.each<[string, ScanFindings]>([
    ["a page", PAGE],
    ["no scan data", { state: "noScanData" }],
  ])("is false when DefectDojo answered with %s", (_, data) => {
    expect(findingsFailed({ data, isError: false })).toBe(false);
  });

  it("is false when a refetch failed while a page is on screen: the page stays", () => {
    expect(findingsFailed({ data: PAGE, isError: true })).toBe(false);
  });
});

describe("environmentLabel", () => {
  it("names the Environment by its CDPipeline and its stage", () => {
    expect(environmentLabel({ cdPipeline: "demo", stage: "dev" })).toBe("demo / dev");
  });
});

describe("isLinkableVulnerabilityId", () => {
  const linkable = (overrides: Partial<ScanFinding>) => {
    const subject = finding({ vulnerabilityIds: ["CVE-2099-1002"], title: "CVE-2099-1002 libcrypto3", ...overrides });
    return subject.vulnerabilityIds.filter((id) => isLinkableVulnerabilityId(subject, id));
  };

  it("links an id of an active finding whose title holds it, in any case", () => {
    expect(linkable({})).toEqual(["CVE-2099-1002"]);
    expect(linkable({ title: "cve-2099-1002 in libcrypto3:3.3.1-r0" })).toEqual(["CVE-2099-1002"]);
  });

  it("leaves an id the title lacks as text: the list's Search matches the title, so its link would open an empty list", () => {
    expect(linkable({ vulnerabilityIds: ["CVE-2099-1002", "GHSA-aaaa-bbbb-cccc"] })).toEqual(["CVE-2099-1002"]);
  });

  it("leaves the ids of a finding that is not active as text: the list opens on Active", () => {
    expect(linkable({ active: false, mitigated: true })).toEqual([]);
  });

  it("leaves an id that Search refuses as text: blank, or longer than the search", () => {
    const long = "A".repeat(FINDING_SEARCH_MAX_LENGTH + 1);

    expect(linkable({ vulnerabilityIds: ["  ", ""], title: "  x" })).toEqual([]);
    expect(linkable({ vulnerabilityIds: [long], title: `${long} x` })).toEqual([]);
    expect(linkable({ vulnerabilityIds: [" CVE-2099-1002 "] })).toEqual([" CVE-2099-1002 "]);
  });

  it("measures an id as Search does, after trimming its spaces", () => {
    const longest = "A".repeat(FINDING_SEARCH_MAX_LENGTH);

    expect(linkable({ vulnerabilityIds: [` ${longest} `], title: `${longest} x` })).toEqual([` ${longest} `]);
  });

  it("links every id of the recorded Image and Runtime findings, of the lists and of the scan panels", () => {
    const findings: ScanFinding[] = [
      ...Object.values(listFixture.lists).flatMap(({ output }) => {
        const list = platformFindingsListSchema.parse(output);
        return list.state === "data" ? list.findings : [];
      }),
      ...Object.values(tabFixture).flatMap(({ scanFindings }) =>
        scanFindings.flatMap(({ output }) => {
          const page = scanFindingsSchema.parse(output);
          return page.state === "data" ? page.findings : [];
        })
      ),
    ].filter(({ vulnerabilityIds }) => vulnerabilityIds.length > 0);

    expect(findings.length).toBeGreaterThan(0);
    for (const subject of findings) {
      const active = { ...subject, active: true };
      expect(
        active.vulnerabilityIds.filter((id) => isLinkableVulnerabilityId(active, id)),
        subject.title
      ).toEqual(subject.vulnerabilityIds);
    }
  });
});

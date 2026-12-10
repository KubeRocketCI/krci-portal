import { summaryScopeOf } from "@my-project/shared";
import { describe, expect, it } from "vitest";
import { ruleLabel } from "@/modules/platform/security/components/defectdojo/utils";
import { recordedDate, recordedList, recordedSummary, recordedUnavailable, type Scenario } from "./seed";
import testbed from "./testbed.json";

const SCENARIOS = Object.keys(testbed.lists) as Scenario[];

describe("the recorded testbed page", () => {
  it.each(SCENARIOS)("%s holds the counts and the date of the scope of its list", (scenario) => {
    const { input } = recordedList(scenario);

    expect(recordedSummary(scenario).input).toEqual(summaryScopeOf(input));
    expect(recordedDate(scenario).input).toEqual({ ...summaryScopeOf(input), newestOnly: true });
  });

  it.each(["notConfigured", "unreachable"] as const)("%s holds the read that says so", (state) => {
    const { summaries, runtime } = recordedUnavailable(state);

    expect(runtime).not.toBeNull();
    expect(summaries).toHaveLength(1);
    expect(summaries[0].output.state).toBe(state);
    expect(summaries[0].input).toEqual(summaryScopeOf(runtime!.input));
  });

  it("holds no Rule cell that prints the file path of its row: the File : line cell shows it", () => {
    const rows = SCENARIOS.flatMap((scenario) => {
      const { output } = recordedList(scenario);
      return output.state === "data" ? output.findings : [];
    });

    expect(rows.length).toBeGreaterThan(0);
    for (const finding of rows) {
      if (finding.filePath) {
        expect(ruleLabel(finding)).not.toContain(finding.filePath);
      }
    }
  });

  it("holds a title that the Rule helper shortens, so the check above can fail", () => {
    const shortened = SCENARIOS.flatMap((scenario) => {
      const { output } = recordedList(scenario);
      return output.state === "data" ? output.findings : [];
    }).filter((finding) => finding.filePath && finding.title.includes(finding.filePath));

    expect(shortened.length).toBeGreaterThan(0);
  });
});

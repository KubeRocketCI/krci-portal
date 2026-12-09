import { summaryScopeOf } from "@my-project/shared";
import { describe, expect, it } from "vitest";
import { recordedPage, recordedUnavailable, type ListScenario } from "./seed";
import testbed from "./testbed.json";

const SCENARIOS = Object.keys(testbed.lists) as ListScenario[];

describe("the recorded testbed pages", () => {
  it.each(SCENARIOS)("%s holds the summary of the scope of its list", (scenario) => {
    const { list, summary } = recordedPage(scenario);

    expect(summary.input).toEqual(summaryScopeOf(list.input));
  });

  it.each(["notConfigured", "unreachable"] as const)("%s holds the summary of the scope of its list", (state) => {
    const { list, summary } = recordedUnavailable(state);

    expect(summary.input).toEqual(summaryScopeOf(list.input));
    expect(summary.output.state).toBe(state);
  });
});

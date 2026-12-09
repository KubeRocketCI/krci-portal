import { CODEBASE_SCAN_LEVELS, DEFECTDOJO_LEVELS, DEFECTDOJO_LEVEL_SCAN_TYPES } from "@my-project/shared";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { OverviewFilter } from "@/modules/platform/security/components/defectdojo/__fixtures__/filterWrappers";
import { TestProviders } from "@/test/utils";
import { SecurityOverview } from ".";
import {
  OVERVIEW_NAMESPACE,
  recordedAnswers,
  recordedOutage,
  seedOverview,
  type OverviewAnswers,
} from "../../__fixtures__/seed";
import { blockName, subGroupName } from "../../utils/copy";

const SCAN_NAMES: readonly string[] = Object.values(DEFECTDOJO_LEVEL_SCAN_TYPES).flat();
const BLOCKS = DEFECTDOJO_LEVELS.map(blockName);
/** The one kind of accessible name that may carry a scan name. */
const SUB_GROUP_NAMES = new Set(
  CODEBASE_SCAN_LEVELS.flatMap((level) => DEFECTDOJO_LEVEL_SCAN_TYPES[level].map((tool) => subGroupName(level, tool)))
);

function renderPage(answers: OverviewAnswers, initialUrl?: string) {
  render(
    <TestProviders seedQueryCache={seedOverview(answers)} initialUrl={initialUrl} contentWrapper={OverviewFilter}>
      <SecurityOverview
        tab={undefined}
        onTabChange={() => {}}
        namespace={OVERVIEW_NAMESPACE}
        clusterName="in-cluster"
      />
    </TestProviders>
  );
}

async function renderRecorded() {
  renderPage(recordedAnswers("active"));
  return Promise.all(BLOCKS.map((name) => screen.findByRole("region", { name })));
}

const occurrences = (text: string, name: string) => text.split(name).length - 1;

describe("the text of the Findings Overview on the recorded testbed answers", () => {
  it("names each scan tool at most once per block, in no accessible name but a sub-group's, and says neither codebase nor workload", async () => {
    const blocks = await renderRecorded();

    for (const block of blocks) {
      for (const name of SCAN_NAMES) {
        expect(
          occurrences(block.textContent ?? "", name),
          `${name} in ${block.getAttribute("aria-label")}`
        ).toBeLessThanOrEqual(1);
      }
      const labels = [...block.querySelectorAll("[aria-label]")]
        .map((element) => element.getAttribute("aria-label") ?? "")
        .filter((label) => !SUB_GROUP_NAMES.has(label));
      for (const label of labels) {
        expect(
          SCAN_NAMES.filter((name) => label.includes(name)),
          label
        ).toEqual([]);
      }
    }
    expect(document.body.textContent).not.toMatch(/codebase|workload/i);
  });

  it("ends a block that has rows with one link to its tab, with no number", async () => {
    const [, image, runtime] = await renderRecorded();

    for (const [block, text] of [
      [image, "All projects"],
      [runtime, "All namespaces"],
    ] as const) {
      const links = within(block).getAllByRole("link");
      expect(links.filter((link) => link.textContent === text)).toHaveLength(1);
      expect(links.at(-1)?.textContent).toBe(text);
    }
  });
});

describe("the failure states of the Findings Overview", () => {
  it("shows a failed Code and Image part in place of its blocks under a state other than Active too", async () => {
    renderPage({ state: "mitigated", codebases: recordedOutage("unreachable").codebases }, "/?state=mitigated");

    expect(
      await screen.findByText("Code and Image findings cannot be loaded. The rest of the page is not affected.")
    ).toBeInTheDocument();
  });

  it("is one state for the page when both parts asked fail, at a Level that shows one of them too", async () => {
    renderPage(recordedOutage("unreachable"), "/?level=code");

    expect(await screen.findByText("Security findings cannot be loaded.")).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Level" })).not.toBeInTheDocument();
  });
});

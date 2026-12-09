// Data: answers of `defectDojo.getEnvironmentSummary` recorded on the testbed (see stage-details/__fixtures__/seed.ts),
// seeded under the key both tabs read. The stories whose names end in Synthetic use data derived from the recording
// (see stage-details/__fixtures__/synthetic.ts): the testbed lacks those states.
// The recording, CDPipeline demo, Application test-go-app: in demo / dev its container test-go-app has High 2 and Info
// 21 and one exposed secret of Critical severity, and its container worker no longer runs. In demo / qa the answer has
// no container of test-go-app. demo / nightly has no runtime test.
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";
import { withAppProviders, withFailingTrpc, withPendingTrpc } from "@sb/index";
import {
  CODEBASE,
  dataOf,
  recorded,
  recordedOutage,
  seededStory,
} from "@/modules/platform/cdpipelines/pages/stage-details/__fixtures__/seed";
import {
  CORE_VOLUME,
  syntheticApplicationNotRunning,
  syntheticApplicationsNotListed,
  syntheticClean,
  syntheticCoreVolume,
  syntheticCustomNamespace,
  syntheticNoVulnerabilityReport,
  syntheticSeveralContainers,
} from "@/modules/platform/cdpipelines/pages/stage-details/__fixtures__/synthetic";
import {
  FORBIDDEN_MESSAGE,
  codebasePath,
  expectNoUnderline,
  expectTooltipOnFocus,
} from "@/modules/platform/security/components/defectdojo/__fixtures__/plays";
import { APPLICATIONS_UNREADABLE } from "./applicationStatus";
import { SecurityColumn } from ".";

const DEV = recorded("demo/dev");

const meta = {
  title: "CDPipelines/Stage/Security Column",
  component: SecurityColumn,
  tags: ["autodocs"],
  args: { environment: DEV.input, clusterName: "in-cluster", codebase: CODEBASE },
} satisfies Meta<typeof SecurityColumn>;

export default meta;
type Story = StoryObj<typeof meta>;

type Scope = ReturnType<typeof within>;

const link = (cdPipeline: string, stage: string, codebase = CODEBASE) =>
  `${codebasePath(DEV.input.namespace, codebase)}?tab=findings&cdPipeline=${cdPipeline}&stage=${stage}`;

/** The whole status element is one link to the Security Findings tab of the Project on this Environment. */
async function expectCellLink(canvas: Scope, visible: string, cdPipeline = "demo", stage = "dev", codebase = CODEBASE) {
  const cell = await canvas.findByRole("link", {
    name: `${visible}, security findings of ${codebase} in ${cdPipeline} / ${stage}`,
  });
  await expect(cell).toHaveAttribute("href", link(cdPipeline, stage, codebase));
  await expectNoUnderline(cell);
  return cell;
}

/** A state with nothing to open: a chip with its word, no link, and what the tooltip says on focus. */
async function expectChipWithoutLink(canvas: Scope, word: string | RegExp, tooltip: string) {
  const chip = await canvas.findByRole("img", { name: word });
  await expect(canvas.queryByRole("link")).not.toBeInTheDocument();
  await expectTooltipOnFocus(chip, [tooltip]);
  return chip;
}

export const Data: Story = {
  ...seededStory(DEV),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // The chips of the worst vulnerability and of the exposed secrets, one tab stop; the container that stopped is ignored.
    const cell = await expectCellLink(canvas, "High 2, 1 secret");
    await expect(cell).toHaveTextContent("High");
    await expect(cell).toHaveTextContent("1 secret");
    await expect(canvas.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    await expectTooltipOnFocus(cell, [
      "Vulnerabilities: High 2 · Info 21",
      "Exposed secrets: Critical 1",
      /Last upload /,
    ]);
  },
};

/** The vulnerabilities come from test-go-app, the exposed secrets from istio-proxy: nothing is added across them. */
export const SeveralContainersSynthetic: Story = {
  ...seededStory(syntheticSeveralContainers),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const cell = await expectCellLink(canvas, "High 2, 3 secrets");
    await expectTooltipOnFocus(cell, ["Vulnerabilities: High 2 · Info 21", "Exposed secrets: Critical 2 · High 1"]);
  },
};

/** The VulnerabilityReport test of test-go-app is missing; its exposed secret stays. */
export const NoVulnerabilityReportSynthetic: Story = {
  ...seededStory(syntheticNoVulnerabilityReport),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expectCellLink(canvas, "1 secret");
  },
};

export const CleanSynthetic: Story = {
  ...seededStory(syntheticClean),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const cell = await expectCellLink(canvas, "Clean");
    await expectTooltipOnFocus(cell, [/^No active findings · Last upload /]);
  },
};

const NO_SCAN_DATA_PLAY: Story["play"] = async ({ canvasElement }) => {
  await expectChipWithoutLink(
    within(canvasElement),
    /No scan data/,
    "The security operator has not reported Runtime findings for this Application."
  );
};

/** The answer has no container of test-go-app: the Project may still hold its Code and Image scans. */
export const NoScanData: Story = { ...seededStory(recorded("demo/qa")), play: NO_SCAN_DATA_PLAY };

export const EnvironmentNoScanData: Story = { ...seededStory(recorded("demo/nightly")), play: NO_SCAN_DATA_PLAY };

/** Every test of the containers of test-go-app is closed. */
export const NotRunningSynthetic: Story = {
  ...seededStory(syntheticApplicationNotRunning),
  play: async ({ canvasElement }) => {
    await expectChipWithoutLink(
      within(canvasElement),
      /Not running/,
      "Findings of stopped containers are not counted."
    );
  },
};

export const NotConfigured: Story = {
  ...seededStory(recordedOutage("notConfigured")),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expectChipWithoutLink(canvas, /Not connected/, "DefectDojo is not connected.");
    await expect(canvas.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
  },
};

/** Retry is a button of its own, beside the chip. */
export const Unreachable: Story = {
  ...seededStory(recordedOutage("unreachable")),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expectChipWithoutLink(canvas, /Unreachable/, "DefectDojo is unreachable.");
    await waitFor(() => expect(canvas.getByRole("button", { name: "Retry" })).toBeEnabled());
    await expect(canvasElement).not.toHaveTextContent(/https?:|token/i);
  },
};

/** The procedure fails, here on a Stage the user may not read: the tooltip carries the server message. */
export const LoadFailed: Story = {
  decorators: [withFailingTrpc(FORBIDDEN_MESSAGE), withAppProviders()],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expectChipWithoutLink(canvas, /Failed to load/, FORBIDDEN_MESSAGE);
    await waitFor(() => expect(canvas.getByRole("button", { name: "Retry" })).toBeEnabled());
  },
};

/** The user may not list the Argo CD Applications: the chip of a failed load, with its Retry. */
export const ApplicationsNotListedSynthetic: Story = {
  ...seededStory(syntheticApplicationsNotListed),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expectChipWithoutLink(canvas, /Failed to load/, APPLICATIONS_UNREADABLE);
    await waitFor(() => expect(canvas.getByRole("button", { name: "Retry" })).toBeEnabled());
  },
};

export const Loading: Story = {
  decorators: [withPendingTrpc(), withAppProviders()],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByRole("status", { name: "Loading security status" })).toBeInTheDocument();
    await expect(canvas.queryByRole("link")).not.toBeInTheDocument();
  },
};

/** An Environment whose namespace is named after neither its Deployment nor itself: the link carries their names. */
export const CustomNamespaceSynthetic: Story = {
  ...seededStory(syntheticCustomNamespace),
  play: async ({ canvasElement }) => {
    const { cdPipeline, stage } = syntheticCustomNamespace.input;

    await expectCellLink(within(canvasElement), "High 2, 1 secret", cdPipeline, stage);
  },
};

/**
 * The column at the narrowest the table gives it, as the testbed page measures it from 1280 px up: 189 px, 165 px inside
 * the padding of the cell. The two chips of test-go-app fit one row.
 */
export const OneRowAtTableFloor: Story = {
  ...seededStory(DEV),
  render: (args) => (
    <div style={{ width: 165 }}>
      <SecurityColumn {...args} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const cell = await expectCellLink(within(canvasElement), "High 2, 1 secret");
    const chipHeight = cell.firstElementChild?.getBoundingClientRect().height ?? 0;

    await expect(cell.getBoundingClientRect().height).toBeLessThanOrEqual(chipHeight + 1);
  },
};

const CORE_CODEBASES = (dataOf(syntheticCoreVolume).applications ?? []).map(({ codebase }) => codebase);

/** The Applications of a core Environment, one with three containers and a three-digit Critical count. */
export const CoreVolumeSynthetic: Story = {
  ...seededStory(syntheticCoreVolume),
  render: ({ environment, clusterName }) => (
    <ul className="w-48 space-y-2">
      {CORE_CODEBASES.map((codebase) => (
        <li key={codebase}>
          <SecurityColumn environment={environment} clusterName={clusterName} codebase={codebase} />
        </li>
      ))}
    </ul>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const { cdPipeline, stage } = DEV.input;
    const { codebase, critical, secrets } = CORE_VOLUME.crowded;

    await expect(
      await canvas.findAllByRole("link", { name: new RegExp(`security findings of .+ in ${cdPipeline} / ${stage}$`) })
    ).toHaveLength(CORE_CODEBASES.length);

    // The Application of three containers shows the verdict of its most severe one. Its two chips stay inside the
    // narrow column.
    const cell = await canvas.findByRole("link", {
      name: new RegExp(`^Critical ${critical}, ${secrets} secrets.*${codebase}`),
    });
    await expect(cell.getBoundingClientRect().width).toBeLessThanOrEqual(
      (cell.parentElement?.getBoundingClientRect().width ?? 0) + 1
    );
    await expectNoUnderline(cell);
  },
};

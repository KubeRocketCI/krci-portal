// Data: the answer of `defectDojo.getPipelineEnvironments` recorded on the testbed for CDPipeline demo (see
// cdpipelines/pages/details/__fixtures__/seed.ts), seeded under the key of the hook. The stories whose names end in
// Synthetic use data derived from the recording (see synthetic.ts): the testbed lacks those states.
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactNode } from "react";
import { expect, waitFor, within } from "storybook/test";
import { withAppProviders, withFailingTrpc, withPendingTrpc } from "@sb/index";
import {
  RECORDED,
  environmentsOf,
  recordedOutage,
  seeded,
} from "@/modules/platform/cdpipelines/pages/details/__fixtures__/seed";
import {
  syntheticClean,
  syntheticSecretsCut,
} from "@/modules/platform/cdpipelines/pages/details/__fixtures__/synthetic";
import { SECRETS_TRUNCATED_NOTE } from "@/modules/platform/security/components/defectdojo/constants";
import { FORBIDDEN_MESSAGE, stagePath } from "@/modules/platform/security/components/defectdojo/__fixtures__/plays";
import { EnvironmentSecurity } from ".";

const { namespace, cdPipeline } = RECORDED.input;

const STAGES = environmentsOf(RECORDED).map(({ stage }) => stage);

const paramsOf = (stage: string) => ({ clusterName: "in-cluster", namespace, cdPipeline, stage });

/** The frame of an Environment card: its width and padding, without the watches of the real card. */
function CardFrame({ children }: { children: ReactNode }) {
  return (
    <div className="bg-card border-border relative flex w-52 flex-col items-start rounded-2xl border-2 p-4">
      {children}
    </div>
  );
}

const meta = {
  title: "CDPipelines/CDPipeline/Environment Security",
  component: EnvironmentSecurity,
  tags: ["autodocs"],
  args: { params: paramsOf("dev") },
  render: (args) => (
    <CardFrame>
      <EnvironmentSecurity {...args} />
    </CardFrame>
  ),
} satisfies Meta<typeof EnvironmentSecurity>;

export default meta;
type Story = StoryObj<typeof meta>;

type Scope = ReturnType<typeof within>;

/** The row opens the Overview tab of its Stage; its name is the row in words. */
async function expectLink(canvas: Scope, stage: string, words: string): Promise<void> {
  const link = await canvas.findByRole("link", { name: `Security findings of ${stage}: ${words}` });
  await expect(link).toHaveAttribute("href", `${stagePath(namespace, cdPipeline, stage)}?tab=overview`);
}

/** An outage: its words and, for a failure, a Retry; no link, as there is nothing of the Environment to open. */
async function expectOutage(canvas: Scope, text: string, retry: boolean): Promise<void> {
  await expect(await canvas.findByText(text)).toBeVisible();
  await expect(canvas.queryByRole("link")).not.toBeInTheDocument();
  if (retry) {
    await waitFor(() => expect(canvas.getByRole("button", { name: "Retry" })).toBeEnabled());
  } else {
    await expect(canvas.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
  }
}

export const WithFindings: Story = {
  decorators: seeded(RECORDED),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expectLink(canvas, "dev", "Vulnerabilities Critical 3, High 4, Medium 4, Low 1, Info 21; 2 secrets");
    await expect(canvas.getByText("2 secrets")).toBeVisible();
  },
};

export const RemoteCluster: Story = {
  args: { params: paramsOf("prod") },
  decorators: seeded(RECORDED),
  play: async ({ canvasElement }) => {
    await expectLink(within(canvasElement), "prod", "Vulnerabilities High 2, Medium 1");
  },
};

export const CleanSynthetic: Story = {
  args: { params: paramsOf("qa") },
  decorators: seeded(syntheticClean),
  play: async ({ canvasElement }) => {
    await expectLink(within(canvasElement), "qa", "Clean");
  },
};

export const NotRunning: Story = {
  args: { params: paramsOf("stopped") },
  decorators: seeded(RECORDED),
  play: async ({ canvasElement }) => {
    await expectLink(within(canvasElement), "stopped", "Not running");
  },
};

export const NoScanData: Story = {
  args: { params: paramsOf("nightly") },
  decorators: seeded(RECORDED),
  play: async ({ canvasElement }) => {
    await expectLink(within(canvasElement), "nightly", "No scan data");
  },
};

/** Every Environment of demo side by side: the rows keep one height, so the cards do. */
export const AllEnvironments: Story = {
  decorators: seeded(RECORDED),
  render: () => (
    <div className="flex items-start gap-4">
      {STAGES.map((stage) => (
        <CardFrame key={stage}>
          <EnvironmentSecurity params={paramsOf(stage)} />
        </CardFrame>
      ))}
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getAllByRole("link")).toHaveLength(STAGES.length));
    const heights = STAGES.map(
      (stage) => canvas.getByTestId(`environment-security-${stage}`).getBoundingClientRect().height
    );
    await expect(new Set(heights).size).toBe(1);
  },
};

export const SecretsCutSynthetic: Story = {
  decorators: seeded(syntheticSecretsCut),
  play: async ({ canvasElement }) => {
    const link = await within(canvasElement).findByRole("link");

    await expect(link.getAttribute("title")).toContain(SECRETS_TRUNCATED_NOTE);
  },
};

export const NotConfigured: Story = {
  decorators: seeded(recordedOutage("notConfigured")),
  play: async ({ canvasElement }) => {
    await expectOutage(within(canvasElement), "DefectDojo is not connected", false);
  },
};

export const Unreachable: Story = {
  decorators: seeded(recordedOutage("unreachable")),
  play: async ({ canvasElement }) => {
    await expectOutage(within(canvasElement), "DefectDojo is unreachable", true);
    await expect(canvasElement).not.toHaveTextContent(/https?:|token/i);
  },
};

/** The procedure fails, here with a 403 of Kubernetes: the row shows no text of the error. */
export const LoadFailed: Story = {
  decorators: [withFailingTrpc(FORBIDDEN_MESSAGE), withAppProviders()],
  play: async ({ canvasElement }) => {
    await expectOutage(within(canvasElement), "Failed to load security findings", true);
    await expect(canvasElement).not.toHaveTextContent(FORBIDDEN_MESSAGE);
  },
};

export const Loading: Story = {
  decorators: [withPendingTrpc(), withAppProviders()],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByRole("status")).toBeInTheDocument();
    await expect(canvas.queryByRole("link")).not.toBeInTheDocument();
  },
};

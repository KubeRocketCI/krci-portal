// Data: answers of `defectDojo.getEnvironmentSummary` recorded on the testbed (see stage-details/__fixtures__/seed.ts),
// seeded under the key both tabs read. The stories whose names end in Synthetic use data derived from the recording
// (see stage-details/__fixtures__/synthetic.ts): the testbed lacks those states.
// The recording, CDPipeline demo: demo / dev (in-cluster, krci-demo-dev) has Critical 3, High 4, Medium 4, Low 1 and
// Info 21, the exposed secrets Critical 1 and High 1, 5 running containers of which 4 belong to no Application, and one
// that no longer runs. demo / prod runs on remote-cluster (krci-demo-prod) with no exposed-secrets scan. demo / shadow
// (krci-other-dev) runs one container of no Application. demo / nightly has no runtime test, demo / stopped (eks-sandbox,
// krci-demo-prod) only closed ones.
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { NamespacePlace } from "@my-project/shared";
import type { ReactNode } from "react";
import { expect, waitFor, within } from "storybook/test";
import { withAppProviders, withFailingTrpc, withPendingTrpc } from "@sb/index";
import { formatCount } from "@/core/utils/format/count";
import {
  dataOf,
  recorded,
  recordedOutage,
  seededStory,
  type Answer,
} from "@/modules/platform/cdpipelines/pages/stage-details/__fixtures__/seed";
import {
  CORE_VOLUME,
  syntheticApplicationsNotListed,
  syntheticClean,
  syntheticCoreVolume,
  syntheticCustomNamespace,
  syntheticNoActiveSecret,
  syntheticSecretsTruncated,
} from "@/modules/platform/cdpipelines/pages/stage-details/__fixtures__/synthetic";
import { SECRETS_TRUNCATED_NOTE } from "@/modules/platform/security/components/defectdojo/constants";
import { LABEL_FLOOR_PX } from "@/modules/platform/security/components/shared/StackedProgressBar/layout";
import {
  FORBIDDEN_MESSAGE,
  expectNoUnderline,
  expectTooltipOnFocus,
} from "@/modules/platform/security/components/defectdojo/__fixtures__/plays";
import { placeLabel } from "@/modules/platform/security/components/defectdojo/utils";
import { EnvironmentSecurity } from ".";

const DEV = recorded("demo/dev");

const meta = {
  title: "CDPipelines/Stage/Environment Security",
  component: EnvironmentSecurity,
  tags: ["autodocs"],
  args: { environment: DEV.input, clusterName: "in-cluster" },
} satisfies Meta<typeof EnvironmentSecurity>;

export default meta;
type Story = StoryObj<typeof meta>;

type Scope = ReturnType<typeof within>;

const VULNERABILITIES = "Runtime · vulnerabilities of all containers of this Environment";
const SECRETS = "Runtime · exposed secrets in all containers of this Environment";

async function securityCard(canvasElement: HTMLElement): Promise<Scope> {
  const card = within(await within(canvasElement).findByTestId("environment-security"));
  await expect(card.getByRole("heading", { name: "Runtime security" })).toBeVisible();
  return card;
}

// The lists open on the portal's cluster, filtered to the cluster and the namespace of the Stage.
const listHref = (path: string, fixed: string[], { cluster, namespace }: NamespacePlace, severity?: string) => {
  const query = [...fixed, `cluster=%5B%22${cluster}%22%5D`, `namespace=${namespace}`];
  if (severity) query.push(`severity=${severity}`);
  return `/c/in-cluster${path}?${query.join("&")}`;
};

const vulnerabilitiesHref = (place: NamespacePlace, severity?: string) =>
  listHref("/security/trivy/vulnerabilities", ["level=runtime"], place, severity);

const secretsHref = (place: NamespacePlace, severity?: string) =>
  listHref("/security/container/exposed-secrets", [], place, severity);

/** The two figure titles lead to the lists of the namespace the answer names. */
async function expectListLinks(card: Scope, answer: Answer): Promise<void> {
  const { place } = dataOf(answer);
  await expect(card.getByRole("link", { name: "Vulnerabilities, all severities in this Environment" })).toHaveAttribute(
    "href",
    vulnerabilitiesHref(place)
  );
  await expect(card.getByRole("link", { name: "Exposed secrets, all severities in this Environment" })).toHaveAttribute(
    "href",
    secretsHref(place)
  );
}

async function expectDefectDojoLink(card: Scope, answer: Answer): Promise<void> {
  const { place, runtime } = dataOf(answer);
  await expect(
    card.getByRole("link", { name: `DefectDojo, ${placeLabel(place)} (opens DefectDojo in a new tab)` })
  ).toHaveAttribute("href", runtime.url);
}

/** The block of a severity of a bar: one link, named by what it prints and then by what it opens. */
function block(card: Scope, kind: "vulnerabilities" | "exposed secrets", severity: string, count: number) {
  return card.getByRole("link", {
    name: new RegExp(`${severity} ${formatCount(count)}, ${kind} in this Environment$`),
  });
}

export const Data: Story = {
  ...seededStory(DEV),
  play: async ({ canvasElement }) => {
    const card = await securityCard(canvasElement);
    const { place } = dataOf(DEV);

    await expect(card.getByText("4 of 5 containers belong to no Application.")).toBeVisible();
    await expectDefectDojoLink(card, DEV);
    await expectListLinks(card, DEV);
    for (const link of card.getAllByRole("link")) {
      await expectNoUnderline(link);
    }

    await expect(
      card.getByRole("group", { name: `${VULNERABILITIES}: Critical 3, High 4, Medium 4, Low 1, Info 21` })
    ).toBeVisible();
    await expect(
      card.getByRole("group", { name: `${SECRETS}: Critical 1, High 1, Medium 0, Low 0, Info 0` })
    ).toBeVisible();
    await expect(block(card, "vulnerabilities", "Critical", 3)).toHaveAttribute(
      "href",
      vulnerabilitiesHref(place, "Critical")
    );
    await expect(block(card, "exposed secrets", "High", 1)).toHaveAttribute("href", secretsHref(place, "High"));

    // One tooltip per bar, opened by the focus of any of its blocks: the counts, the date, the stopped container.
    await expectTooltipOnFocus(block(card, "vulnerabilities", "High", 4), [
      "Vulnerabilities: Critical 3 · High 4 · Medium 4 · Low 1 · Info 21",
      /Last upload /,
      "Not running: 1",
    ]);
    await expectTooltipOnFocus(block(card, "exposed secrets", "Critical", 1), ["Exposed secrets: Critical 1 · High 1"]);
  },
};

const PROD = recorded("demo/prod");

/** The lists open on the portal's cluster, filtered to the cluster of the Stage; the exposed secrets were never scanned. */
export const RemoteClusterWithoutSecretsScan: Story = {
  ...seededStory(PROD),
  play: async ({ canvasElement }) => {
    const card = await securityCard(canvasElement);

    await expectListLinks(card, PROD);
    await expectDefectDojoLink(card, PROD);
    await expect(card.getByRole("group", { name: new RegExp(`^${VULNERABILITIES}: `) })).toBeVisible();
    await expect(card.queryByRole("group", { name: new RegExp(`^${SECRETS}`) })).not.toBeInTheDocument();
    await expect(card.getByText("No scan data")).toBeVisible();
    await expect(card.queryByText(/belongs? to no Application/)).not.toBeInTheDocument();
  },
};

const SHADOW = recorded("demo/shadow");

/** Only a container of no Application runs here: the sentence says "belongs". */
export const WithoutApplication: Story = {
  ...seededStory(SHADOW),
  play: async ({ canvasElement }) => {
    const card = await securityCard(canvasElement);

    await expect(card.getByText("1 of 1 container belongs to no Application.")).toBeVisible();
    await expectListLinks(card, SHADOW);
  },
};

export const NoActiveSecretSynthetic: Story = {
  ...seededStory(syntheticNoActiveSecret),
  play: async ({ canvasElement }) => {
    const card = await securityCard(canvasElement);

    await expect(within(card.getByRole("region", { name: "Exposed secrets" })).getByText("None")).toBeVisible();
    await expect(card.queryByText("No scan data")).not.toBeInTheDocument();
    await expect(card.queryByRole("group", { name: new RegExp(`^${SECRETS}`) })).not.toBeInTheDocument();
  },
};

export const SecretsTruncatedSynthetic: Story = {
  ...seededStory(syntheticSecretsTruncated),
  play: async ({ canvasElement }) => {
    const card = await securityCard(canvasElement);

    await expect(
      within(card.getByRole("region", { name: "Exposed secrets" })).getByText(SECRETS_TRUNCATED_NOTE)
    ).toBeVisible();
  },
};

/** The user may not list the Argo CD Applications: the bars stay, the sentence goes. */
export const ApplicationsNotListedSynthetic: Story = {
  ...seededStory(syntheticApplicationsNotListed),
  play: async ({ canvasElement }) => {
    const card = await securityCard(canvasElement);

    await expect(card.getByRole("group", { name: new RegExp(`^${VULNERABILITIES}`) })).toBeVisible();
    await expect(card.queryByText(/to no Application/)).not.toBeInTheDocument();
  },
};

export const CleanSynthetic: Story = {
  ...seededStory(syntheticClean),
  play: async ({ canvasElement }) => {
    const card = await securityCard(canvasElement);

    const chip = card.getByRole("img", { name: /Clean/ });

    await expect(chip).toBeVisible();
    await expect(card.getByText(/^· .+, 20\d\d$/)).toBeVisible();
    await expect(card.queryByRole("group")).not.toBeInTheDocument();
    await expectDefectDojoLink(card, syntheticClean);
    // The date is printed beside the chip, so the chip has no tooltip.
    await expect(chip).not.toHaveAttribute("tabindex");
  },
};

export const NoScanData: Story = {
  ...seededStory(recorded("demo/nightly")),
  play: async ({ canvasElement }) => {
    const card = await securityCard(canvasElement);

    await expect(card.getByRole("img", { name: /No scan data/ })).toBeVisible();
    await expect(card.queryByRole("link")).not.toBeInTheDocument();
    await expectTooltipOnFocus(card.getByRole("img", { name: /No scan data/ }), [
      "The security operator has not reported Runtime findings for this Environment.",
    ]);
  },
};

const STOPPED = recorded("demo/stopped");

/** Every runtime test of the namespace is closed: the sentence is printed, so the chip has no tooltip. */
export const NotRunning: Story = {
  ...seededStory(STOPPED),
  play: async ({ canvasElement }) => {
    const card = await securityCard(canvasElement);

    const chip = card.getByRole("img", { name: /Not running/ });

    await expect(chip).toBeVisible();
    await expect(chip).not.toHaveAttribute("tabindex");
    await expect(
      card.getByText("No container is running. Findings of stopped containers are not counted.")
    ).toBeVisible();
    await expect(card.queryByRole("group")).not.toBeInTheDocument();
    await expect(card.queryByRole("link", { name: /all severities/ })).not.toBeInTheDocument();
    await expectDefectDojoLink(card, STOPPED);
  },
};

export const NotConfigured: Story = {
  ...seededStory(recordedOutage("notConfigured")),
  play: async ({ canvasElement }) => {
    const card = await securityCard(canvasElement);

    await expect(card.getByRole("img", { name: /Not connected/ })).toBeVisible();
    await expect(card.getByText("DefectDojo is not connected.")).toBeVisible();
    await expect(card.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    await expect(card.queryByRole("link")).not.toBeInTheDocument();
  },
};

export const Unreachable: Story = {
  ...seededStory(recordedOutage("unreachable")),
  play: async ({ canvasElement }) => {
    const card = await securityCard(canvasElement);

    await expect(card.getByRole("img", { name: /Unreachable/ })).toBeVisible();
    await expect(card.getByText("DefectDojo is unreachable.")).toBeVisible();
    await waitFor(() => expect(card.getByRole("button", { name: "Retry" })).toBeEnabled());
    await expect(canvasElement).not.toHaveTextContent(/https?:|token/i);
  },
};

/** The procedure fails, here on a Stage the user may not read. */
export const LoadFailed: Story = {
  decorators: [withFailingTrpc(FORBIDDEN_MESSAGE), withAppProviders()],
  play: async ({ canvasElement }) => {
    const card = await securityCard(canvasElement);

    await expect(await card.findByRole("img", { name: /Failed to load/ })).toBeVisible();
    await expect(card.getByText(FORBIDDEN_MESSAGE)).toBeVisible();
    await waitFor(() => expect(card.getByRole("button", { name: "Retry" })).toBeEnabled());
  },
};

export const Loading: Story = {
  decorators: [withPendingTrpc(), withAppProviders()],
  play: async ({ canvasElement }) => {
    const card = await securityCard(canvasElement);

    await expect(card.getByRole("status", { name: "Loading security status" })).toBeInTheDocument();
    await expect(card.queryByRole("link")).not.toBeInTheDocument();
  },
};

const coreVolume = seededStory(syntheticCoreVolume);

/** Every Critical and High block of both bars prints its count, in a box no narrower than the label floor. */
async function expectAttentionBlocksPrint(card: Scope): Promise<void> {
  const bars = [
    ["vulnerabilities", CORE_VOLUME.vulnerabilities],
    ["exposed secrets", CORE_VOLUME.secrets],
  ] as const;
  for (const [kind, counts] of bars) {
    for (const severity of ["Critical", "High"] as const) {
      const count = counts[severity];
      if (count === 0) continue;
      const found = block(card, kind, severity, count);
      await expect(found.textContent).toMatch(
        new RegExp(`^(${severity.charAt(0)}|${severity}) ${formatCount(count)}$`)
      );
      await expect(found.getBoundingClientRect().width).toBeGreaterThanOrEqual(LABEL_FLOOR_PX - 1);
    }
  }
}

/** Counts of three and four digits and most containers of no Application: "C 212" prints, no label is cut. */
export const CoreVolumeSynthetic: Story = {
  ...coreVolume,
  play: async ({ canvasElement }) => {
    const card = await securityCard(canvasElement);
    const { withoutApplication } = CORE_VOLUME;

    await expect(
      card.getByText(
        `${withoutApplication} of ${dataOf(syntheticCoreVolume).containers.scanned} containers belong to no Application.`
      )
    ).toBeVisible();
    await expectAttentionBlocksPrint(card);
  },
};

/** The namespace is named after neither the Deployment nor the Environment: the links and the label carry it. */
export const CustomNamespaceSynthetic: Story = {
  ...seededStory(syntheticCustomNamespace),
  play: async ({ canvasElement }) => {
    const card = await securityCard(canvasElement);
    const { place } = dataOf(syntheticCustomNamespace);
    const { cdPipeline, stage } = syntheticCustomNamespace.input;

    await expectListLinks(card, syntheticCustomNamespace);
    await expect(block(card, "vulnerabilities", "Critical", 3)).toHaveAttribute(
      "href",
      vulnerabilitiesHref(place, "Critical")
    );
    await expectDefectDojoLink(card, syntheticCustomNamespace);
    for (const link of card.getAllByRole("link")) {
      await expect(link.getAttribute("href") ?? "").not.toMatch(new RegExp(`${cdPipeline}|${stage}`));
    }
  },
};

function inWidth(width: number) {
  return (Story: () => ReactNode) => <div style={{ width }}>{Story()}</div>;
}

/** The Card pads 20 px on each side; the two figures share the content 2 rem apart once it is 56 rem (`@4xl`) wide. */
const CARD_PADDING_PX = 40;
const FIGURE_GAP_PX = 32;
const STACK_BELOW_PX = 896;

/** The width of the card, padding included, on the Stage page of the testbed at four viewport widths. */
const CARD_AT_VIEWPORT = { 1146: 842, 1280: 976, 1440: 1136, 1920: 1616 } as const;

/** One bar per row where the content is under 56 rem, as wide as the content; otherwise half of it less the gap. */
function barLayout(card: number): { bar: number; stacked: boolean } {
  const content = card - CARD_PADDING_PX;
  return content < STACK_BELOW_PX
    ? { bar: content, stacked: true }
    : { bar: (content - FIGURE_GAP_PX) / 2, stacked: false };
}

function coreVolumeAt(viewport: keyof typeof CARD_AT_VIEWPORT): Story {
  const width = CARD_AT_VIEWPORT[viewport];
  const { bar, stacked } = barLayout(width);
  return {
    ...coreVolume,
    decorators: [inWidth(width), ...coreVolume.decorators],
    play: async ({ canvasElement }) => {
      const card = await securityCard(canvasElement);
      const box = (name: string) => card.getByRole("group", { name: new RegExp(`^${name}`) }).getBoundingClientRect();
      const vulnerabilities = box(VULNERABILITIES);
      const secrets = box(SECRETS);

      await expect(Math.abs(vulnerabilities.width - bar)).toBeLessThanOrEqual(1);
      await expect(Math.abs(secrets.width - bar)).toBeLessThanOrEqual(1);
      if (stacked) {
        await expect(secrets.top).toBeGreaterThanOrEqual(vulnerabilities.bottom - 1);
      } else {
        await expect(Math.abs(secrets.top - vulnerabilities.top)).toBeLessThanOrEqual(1);
      }
      await expectAttentionBlocksPrint(card);
    },
  };
}

/** At 1146 px the figures stack, each bar as wide as the content of the card. */
export const CoreVolumeAt1146Synthetic: Story = coreVolumeAt(1146);

/** At 1280 px the two bars sit side by side and have one width, whatever their counts. */
export const CoreVolumeAt1280Synthetic: Story = coreVolumeAt(1280);

export const CoreVolumeAt1440Synthetic: Story = coreVolumeAt(1440);

export const CoreVolumeAt1920Synthetic: Story = coreVolumeAt(1920);

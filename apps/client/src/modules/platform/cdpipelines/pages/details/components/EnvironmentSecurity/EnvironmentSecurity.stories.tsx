// The row of Environment cards of the Deployment page, each card with its security block.
// Data: the answer of `defectDojo.getPipelineEnvironments` recorded on the testbed for the Deployment demo (see
// cdpipelines/pages/details/__fixtures__/seed.ts), seeded under the key of the hook. In the recording dev has
// Critical 3, High 4, Medium 4, Low 1 and Info 21, and the exposed secrets Critical 1 and High 1; qa Critical 1 and
// High 1; prod High 2 and Medium 1; shadow, whose Stage runs in krci-other-dev, 9 of each level but Info; qa, prod and
// shadow have no exposed-secrets scan. nightly has no runtime test; stopped has closed ones only. The stories whose
// names end in Synthetic use data of synthetic.ts: the states and volumes the testbed lacks.
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { withAppProviders, withFailingTrpc, withPendingTrpc } from "@sb/index";
import { OVERFLOW_TOLERANCE_PX } from "@/core/utils/horizontal-scroll";
import { STATUS_COLOR } from "@/k8s/constants/colors";
import {
  RECORDED,
  environmentsOf,
  recordedOutage,
  seeded,
  type Answer,
} from "@/modules/platform/cdpipelines/pages/details/__fixtures__/seed";
import { stagesOf } from "@/modules/platform/cdpipelines/pages/details/__fixtures__/stages";
import {
  syntheticClean,
  syntheticCoreVolume,
  syntheticEightEnvironments,
  syntheticFourDigit,
  syntheticZeroCriticalHigh,
} from "@/modules/platform/cdpipelines/pages/details/__fixtures__/synthetic";
import { HorizontalEnvironmentFlow } from "@/modules/platform/cdpipelines/pages/details/components/HorizontalEnvironmentFlow";
import {
  PipelineEnvironmentCardView,
  type PipelineEnvironmentCardProps,
} from "@/modules/platform/cdpipelines/pages/details/components/PipelineEnvironmentCard";
import { SECRETS_TRUNCATED_NOTE } from "@/modules/platform/security/components/defectdojo/constants";
import {
  FORBIDDEN_MESSAGE,
  expectNoUnderline,
  expectTooltipOnFocus,
  stagePath,
} from "@/modules/platform/security/components/defectdojo/__fixtures__/plays";
import { CHIP_TOOLTIP_DELAY_MS } from "@/modules/platform/security/components/shared/chip";
import { getSeverityBadgeClasses } from "@/modules/platform/security/constants/severity";

const { namespace, cdPipeline } = RECORDED.input;
const PAGE = {
  params: { clusterName: "in-cluster", namespace, name: cdPipeline },
  search: { tab: "environments" },
} as const;

/** The page around the row: the 16 rem sidebar and the 1.5 rem padding on each side of the page content. */
const PAGE_CHROME_PX = 304;

/** A card of fixed data: the live card reads its route and the Argo CD health of its Stage. */
function FixtureCard(props: PipelineEnvironmentCardProps) {
  return <PipelineEnvironmentCardView {...props} page={PAGE} healthColor={STATUS_COLOR.SUCCESS} />;
}

interface EnvironmentRowProps {
  /** The Environments of the row, in promotion order. */
  environments: readonly string[];
  /** The width of the browser: the row takes it less the page chrome. */
  viewport: number;
}

function EnvironmentRow({ environments, viewport }: EnvironmentRowProps) {
  return (
    <div style={{ width: viewport - PAGE_CHROME_PX }}>
      <HorizontalEnvironmentFlow
        stages={stagesOf(environments)}
        selectedEnvironment={environments[0]}
        input={RECORDED.input}
        clusterName={PAGE.params.clusterName}
        Card={FixtureCard}
      />
    </div>
  );
}

const DEMO = ["dev", "qa", "prod", "shadow"];

const namesOf = (answer: Answer) => environmentsOf(answer).map(({ stage }) => stage);

const meta = {
  title: "CDPipelines/CDPipeline/Environment Security",
  component: EnvironmentRow,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
  args: { environments: DEMO, viewport: 1440 },
} satisfies Meta<typeof EnvironmentRow>;

export default meta;
type Story = StoryObj<typeof meta>;

type Scope = ReturnType<typeof within>;

const CAPTION = "Runtime · all containers of this Environment";
const LABEL = "Runtime vulnerabilities";

/** The name of the cue of a side, or of either side. */
const cueName = (side = "(left|right)") => new RegExp(`^\\d+ Environments? to the ${side}: `);

/** The block links of the row: each is named down to its Environment and what its figures count. */
const blockLinks = (scope: Scope) => scope.queryAllByRole("link", { name: new RegExp(`: ${CAPTION}$`) });

const cueOf = (scope: Scope, side: "left" | "right") => scope.queryByRole("button", { name: cueName(side) });

function scrollerOf(canvasElement: HTMLElement): HTMLElement {
  const scroller = canvasElement.querySelector<HTMLElement>("[data-tour='deployment-env-flow']");
  if (!scroller) throw new Error("The row has no scroller");
  return scroller;
}

const slotsOf = (canvasElement: HTMLElement) =>
  Array.from(canvasElement.querySelectorAll<HTMLElement>("[data-environment]"));

function slotOf(canvasElement: HTMLElement, name: string): HTMLElement {
  const slot = slotsOf(canvasElement).find((element) => element.dataset.environment === name);
  if (!slot) throw new Error(`The row has no card ${name}`);
  return slot;
}

/** The card is fully inside the visible width of the row. */
function expectInView(slot: HTMLElement, scroller: HTMLElement): void {
  const box = slot.getBoundingClientRect();
  const left = scroller.getBoundingClientRect().left;
  expect(box.left).toBeGreaterThanOrEqual(left - OVERFLOW_TOLERANCE_PX);
  expect(box.right).toBeLessThanOrEqual(left + scroller.clientWidth + OVERFLOW_TOLERANCE_PX);
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The mark of a revealed card, outside its box: a 2 px ring 2 px off it (`revealElement`). */
const RING_PX = 4;

async function expectPlainWords(canvasElement: HTMLElement): Promise<void> {
  const text = canvasElement.textContent ?? "";
  for (const word of ["Trivy", "Anchore", "Grype", "Semgrep", "Gitleaks", "secret", "workload", "codebase"]) {
    await expect(text).not.toContain(word);
  }
}

export const Data: Story = {
  decorators: seeded(RECORDED),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const dev = await canvas.findByRole("link", {
      name: `C 3 H 4 2, Critical 3, High 4, Medium 4, Low 1, Info 21, Exposed secrets: 2, dev: ${CAPTION}`,
    });

    // One link to the Overview tab of the Environment page: its content is one hidden piece, with no tab stop of its
    // own, and the link has no native title.
    await expect(dev).toHaveAttribute("href", `${stagePath(namespace, cdPipeline, "dev")}?tab=overview`);
    await expect(dev).not.toHaveAttribute("title");
    await expect(dev.firstElementChild).toHaveAttribute("aria-hidden", "true");
    await expect(dev.querySelectorAll("a, button, [tabindex]")).toHaveLength(0);
    await expect(blockLinks(canvas)).toHaveLength(DEMO.length);

    // The key chip: the total of the exposed secrets in the soft Low chip, with the key icon.
    const key = within(dev).getByText("2");
    await expect(key).toHaveClass("rounded-full", "bg-severity-low-soft", "text-severity-low-soft-foreground");
    await expect(key.querySelector("svg")).toHaveClass("lucide-key-round");
    await expect(key.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    const icon = key.querySelector("svg")?.getBoundingClientRect();
    await expect([icon?.width, icon?.height]).toEqual([12, 12]);

    // A dash, never 0, where the namespace has no exposed-secrets scan.
    await expect(
      canvas.getByRole("link", {
        name: `C 0 H 2 —, Critical 0, High 2, Medium 1, Low 0, Info 0, Exposed secrets: no scan data, prod: ${CAPTION}`,
      })
    ).toBeVisible();

    // The link look of a card: the pointer, and no underline.
    await expect(getComputedStyle(dev).cursor).toBe("pointer");
    await expectNoUnderline(dev);

    // Nothing above the row while the answer has figures, and no scanner name.
    await expect(canvas.queryByText(LABEL)).not.toBeInTheDocument();
    await expectPlainWords(canvasElement);

    await expectTooltipOnFocus(dev, [
      "Vulnerabilities: Critical 3 · High 4 · Medium 4 · Low 1 · Info 21",
      "Exposed secrets: Critical 1 · High 1",
      /Last upload \w+/,
    ]);
  },
};

export const ZeroCriticalHighSynthetic: Story = {
  args: { environments: namesOf(syntheticZeroCriticalHigh) },
  decorators: seeded(syntheticZeroCriticalHigh),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const dev = await canvas.findByRole("link", {
      name: `C 0 H 0 0, Critical 0, High 0, Medium 6, Low 3, Info 12, Exposed secrets: 0, dev: ${CAPTION}`,
    });

    // C, H and the key stay in place as muted zeros, the key with its icon; none is a chip. The bar draws the rest.
    const zeros = within(dev).getAllByText("0");
    await expect(zeros).toHaveLength(3);
    for (const zero of zeros) {
      await expect(zero).toHaveClass("text-muted-foreground");
      await expect(zero).not.toHaveClass("rounded-full");
    }
    await expect(zeros[2].querySelector("svg")).toHaveClass("lucide-key-round");
    await expect(dev.querySelector("div.h-2")).not.toBeNull();

    // Only exposed secrets: no bar, and the figures still printed.
    const qa = canvas.getByRole("link", {
      name: `C 0 H 0 3, Critical 0, High 0, Medium 0, Low 0, Info 0, Exposed secrets: 3, qa: ${CAPTION}`,
    });
    await expect(qa.querySelector("div.h-2")).toBeNull();
  },
};

export const CleanSynthetic: Story = {
  decorators: seeded(syntheticClean),
  play: async ({ canvasElement }) => {
    const qa = await within(canvasElement).findByRole("link", { name: new RegExp(`^Clean, .+, qa: ${CAPTION}$`) });

    await expect(qa).toHaveTextContent(/^Clean · \S/);
    await expect(qa).toHaveAttribute("href", `${stagePath(namespace, cdPipeline, "qa")}?tab=overview`);
    // The date is printed beside the chip, so the link has no tooltip: focus opens none, also past the pointer delay.
    qa.focus();
    await pause(CHIP_TOOLTIP_DELAY_MS.card + 50);
    await expect(within(document.body).queryByRole("tooltip")).not.toBeInTheDocument();
    qa.blur();
  },
};

/** A state of an Environment: its chip is the link to the Environment page, and the tooltip says what it means. */
const playState =
  (name: string, stage: string, tooltip: string): Story["play"] =>
  async ({ canvasElement }) => {
    const link = await within(canvasElement).findByRole("link", { name: `${name}, ${stage}: ${CAPTION}` });

    await expect(link).toHaveAttribute("href", `${stagePath(namespace, cdPipeline, stage)}?tab=overview`);
    await expectTooltipOnFocus(link, [tooltip]);
  };

export const NoScanData: Story = {
  args: { environments: ["dev", "nightly"] },
  decorators: seeded(RECORDED),
  play: playState(
    "No scan data",
    "nightly",
    "The security operator has not reported Runtime findings for this Environment."
  ),
};

export const NotRunning: Story = {
  args: { environments: ["dev", "stopped"] },
  decorators: seeded(RECORDED),
  play: playState("Not running", "stopped", "Findings of stopped containers are not counted."),
};

/** A state of the whole answer: once above the row, with at most one Retry; the cards carry no block. */
const playWholeAnswer =
  (chip: string, retries: number, tooltip: string): Story["play"] =>
  async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const status = await canvas.findByRole("img", { name: `${LABEL}: ${chip}` });

    await expect(canvas.getAllByRole("img", { name: new RegExp(`^${LABEL}: `) })).toHaveLength(1);
    await expect(blockLinks(canvas)).toHaveLength(0);
    await expect(canvas.getAllByRole("link", { name: /^Select / })).toHaveLength(DEMO.length);
    await expect(canvas.queryAllByRole("button", { name: cueName() })).toHaveLength(0);
    if (retries > 0) {
      await waitFor(() => expect(canvas.getByRole("button", { name: "Retry" })).toBeEnabled());
    }
    await expect(canvas.queryAllByRole("button", { name: "Retry" })).toHaveLength(retries);
    await expect(canvasElement).not.toHaveTextContent(/https?:|token|Forbidden/i);
    await expectTooltipOnFocus(status, [tooltip]);
  };

export const NotConfigured: Story = {
  decorators: seeded(recordedOutage("notConfigured")),
  play: playWholeAnswer("Not connected", 0, "DefectDojo is not connected."),
};

export const Unreachable: Story = {
  decorators: seeded(recordedOutage("unreachable")),
  play: playWholeAnswer("Unreachable", 1, "DefectDojo is unreachable."),
};

/** The procedure fails, here with a 403 of Kubernetes: the tooltip carries the server's message, the row none. */
export const LoadFailed: Story = {
  decorators: [withFailingTrpc(FORBIDDEN_MESSAGE), withAppProviders()],
  play: playWholeAnswer("Failed to load", 1, FORBIDDEN_MESSAGE),
};

export const Loading: Story = {
  decorators: [withPendingTrpc(), withAppProviders()],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findAllByRole("status", { name: "Loading security status" })).toHaveLength(DEMO.length);
    await expect(canvas.queryByText(LABEL)).not.toBeInTheDocument();
    await expect(canvas.queryAllByRole("button", { name: cueName() })).toHaveLength(0);
  },
};

export const CoreVolumeSynthetic: Story = {
  args: { environments: namesOf(syntheticCoreVolume) },
  decorators: seeded(syntheticCoreVolume),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const prod = await canvas.findByRole("link", {
      name: `C 1284 H 1402 112+, Critical 1284, High 1402, Medium 310, Low 74, Info 30, Exposed secrets: 112+, prod: ${CAPTION}`,
    });

    await expect(
      canvas.getByRole("link", {
        name: `C 0 H 0 15, Critical 0, High 0, Medium 1320, Low 720, Info 360, Exposed secrets: 15, staging: ${CAPTION}`,
      })
    ).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: `Not running, dr: ${CAPTION}` })).toBeInTheDocument();
    // An Environment with Critical is out of view to the right.
    await waitFor(() => expect(cueOf(canvas, "right")).toHaveTextContent(/^Critical$/));
    await expectTooltipOnFocus(prod, ["Exposed secrets: Critical 4 · High 60 · Medium 48", SECRETS_TRUNCATED_NOTE]);
  },
};

/**
 * shadow's Stage runs in krci-other-dev, a namespace not named after demo and shadow. The server reads the counts by
 * the Stage's namespace (its procedure test pins the tag); the card prints them as for any Environment.
 */
export const CustomNamespace: Story = {
  args: { environments: ["dev", "shadow"] },
  decorators: seeded(RECORDED),
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByRole("link", {
        name: `C 9 H 9 —, Critical 9, High 9, Medium 9, Low 9, Info 0, Exposed secrets: no scan data, shadow: ${CAPTION}`,
      })
    ).toBeVisible();
  },
};

/** At 1280 px two cards are in view: prod (High) and shadow (Critical and High) are out of view to the right. */
export const DataAt1280: Story = {
  args: { viewport: 1280 },
  decorators: seeded(RECORDED),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const sentence = "2 Environments to the right: 1 with Critical, 2 with High vulnerabilities";
    const cue = await canvas.findByRole("button", { name: sentence });

    await expect(cue).toHaveTextContent(/^Critical$/);
    await expect(cueOf(canvas, "left")).toBeNull();
    await expectTooltipOnFocus(cue, [sentence, "Scroll to shadow"]);
  },
};

/**
 * At 1920 px the four cards fit: they share the row equally, each between its basis and its max width, the last one
 * ends at the row's right edge, and the flow takes most of the row.
 */
export const DataAt1920: Story = {
  args: { viewport: 1920 },
  decorators: seeded(RECORDED),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(blockLinks(canvas)).toHaveLength(DEMO.length));
    const scroller = scrollerOf(canvasElement);
    const padding = getComputedStyle(scroller);
    const edge = scroller.getBoundingClientRect().left + scroller.clientLeft;
    const row = {
      left: edge + parseFloat(padding.paddingLeft),
      right: edge + scroller.clientWidth - parseFloat(padding.paddingRight),
    };
    const cards = slotsOf(canvasElement).map((slot) => slot.getBoundingClientRect());
    const widths = cards.map((card) => card.width);
    const heights = cards.map((card) => card.height);

    await expect(scroller.scrollWidth - scroller.clientWidth).toBeLessThanOrEqual(OVERFLOW_TOLERANCE_PX);
    await expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(OVERFLOW_TOLERANCE_PX);
    await expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(OVERFLOW_TOLERANCE_PX);
    for (const width of widths) {
      await expect(width).toBeGreaterThanOrEqual(208);
      await expect(width).toBeLessThanOrEqual(576);
    }
    const last = cards[cards.length - 1];
    await expect(Math.abs(row.right - last.right)).toBeLessThanOrEqual(OVERFLOW_TOLERANCE_PX);
    const first = scroller.firstElementChild?.getBoundingClientRect().left ?? row.left;
    await expect((last.right - first) / (row.right - row.left)).toBeGreaterThanOrEqual(0.85);
    await expect(canvas.queryAllByRole("button", { name: cueName() })).toHaveLength(0);
  },
};

const EIGHT = syntheticEightEnvironments({ serious: true });
const EIGHT_QUIET = syntheticEightEnvironments({ serious: false });

const playEdgeCue: Story["play"] = async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  const scroller = scrollerOf(canvasElement);
  const prod = slotOf(canvasElement, "prod");

  // The first screen: Critical (prod, prod-eu) is out of view to the right, nothing serious to the left.
  const right = await canvas.findByRole("button", {
    name: /^\d Environments to the right: 2 with Critical, [23] with High vulnerabilities$/,
  });
  await expect(right).toHaveTextContent(/^Critical$/);
  await expect(cueOf(canvas, "left")).toBeNull();
  // Its chip is the soft severity chip with its hairline, 20 px high.
  const chip = right.querySelector<HTMLElement>("[data-slot='badge']");
  await expect(chip).toHaveClass("border", ...getSeverityBadgeClasses("Critical").border.split(" "));
  await expect(chip?.getBoundingClientRect().height).toBe(20);
  // The cue floats at the right edge of the row, over the cards.
  const cueBox = right.getBoundingClientRect();
  const rowBox = scroller.getBoundingClientRect();
  await expect(rowBox.right - cueBox.right).toBeGreaterThanOrEqual(0);
  await expect(rowBox.right - cueBox.right).toBeLessThanOrEqual(8);

  // Enter brings the nearest Environment with Critical into view, marks it, and moves the focus to its card.
  right.focus();
  await userEvent.keyboard("{Enter}");
  await expect(prod).toHaveClass("ring-2");
  await waitFor(() => expectInView(prod, scroller), { timeout: 3000 });
  await expect(document.activeElement).toBe(canvas.getByRole("link", { name: "Select prod" }));
  // dev, with High, is now out of view to the left.
  await waitFor(() => expect(cueOf(canvas, "left")).toHaveTextContent(/^High$/));

  // At the end of the row only the cue of the left edge is left, and the last card keeps room for its ring.
  scroller.scrollLeft = scroller.scrollWidth;
  await waitFor(() => expect(cueOf(canvas, "right")).toBeNull());
  await expect(cueOf(canvas, "left")).not.toBeNull();
  const last = slotOf(canvasElement, "dr").getBoundingClientRect();
  const rowRight = scroller.getBoundingClientRect().left + scroller.clientWidth;
  await expect(rowRight - last.right).toBeGreaterThanOrEqual(RING_PX);

  // Back at the start, a pointer click brings prod into view and leaves the focus alone.
  scroller.scrollLeft = 0;
  await waitFor(() => expect(cueOf(canvas, "left")).toBeNull());
  const again = cueOf(canvas, "right");
  if (!again) throw new Error("No cue at the right edge");
  await userEvent.click(again);
  await waitFor(() => expectInView(prod, scroller), { timeout: 3000 });
  await expect(document.activeElement).not.toBe(canvas.getByRole("link", { name: "Select prod" }));
};

const edgeCueAt = (viewport: number): Story => ({
  args: { environments: namesOf(EIGHT), viewport },
  decorators: seeded(EIGHT),
  play: playEdgeCue,
});

export const EdgeCueAt1024Synthetic = edgeCueAt(1024);
export const EdgeCueAt1280Synthetic = edgeCueAt(1280);
export const EdgeCueAt1440Synthetic = edgeCueAt(1440);
export const EdgeCueAt1920Synthetic = edgeCueAt(1920);

export const EdgeCueQuietSynthetic: Story = {
  args: { environments: namesOf(EIGHT_QUIET) },
  decorators: seeded(EIGHT_QUIET),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const scroller = scrollerOf(canvasElement);
    await waitFor(() => expect(blockLinks(canvas)).toHaveLength(8));

    // Eight cards do not fit, and none holds Critical or High: no cue at any scroll.
    await expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth);
    for (const scrollLeft of [0, scroller.scrollWidth / 2, scroller.scrollWidth]) {
      scroller.scrollLeft = scrollLeft;
      await pause(300);
      await expect(canvas.queryAllByRole("button", { name: cueName() })).toHaveLength(0);
    }
  },
};

/** At 1440 px a card is at its least width, so the four-digit figures of prod wrap the key chip under C and H. */
export const FourDigitSynthetic: Story = {
  decorators: seeded(syntheticFourDigit),
  play: async ({ canvasElement }) => {
    const prod = await within(canvasElement).findByRole("link", {
      name: new RegExp(`^C 1284 H 1402 112\\+, .+, prod: ${CAPTION}$`),
    });

    // The key chip wraps under C and H, and every card of the row takes the height of the tallest.
    const critical = within(prod).getByText("1284");
    const key = within(prod).getByText("112+");
    await expect(key.getBoundingClientRect().top).toBeGreaterThan(critical.getBoundingClientRect().bottom);
    const heights = slotsOf(canvasElement).map((slot) => slot.getBoundingClientRect().height);
    await expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(OVERFLOW_TOLERANCE_PX);
  },
};

// The row of Environment cards of the Deployment page, each card with its security block.
// Data: the answer of `defectDojo.getPipelineEnvironments` recorded on the testbed for the Deployment demo (see
// cdpipelines/pages/details/__fixtures__/seed.ts), seeded under the key of the hook. In the recording dev has
// Critical 3, High 4, Medium 4, Low 1 and Info 21, and the exposed secrets Critical 1 and High 1; qa Critical 1 and
// High 1; prod High 2 and Medium 1; shadow, whose Stage runs in krci-other-dev, 9 of each level but Info; qa, prod and
// shadow have no exposed-secrets scan. nightly has no runtime test; stopped has closed ones only. The stories whose
// names end in Synthetic use data of synthetic.ts: the states and volumes the testbed lacks.
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, userEvent, waitFor, within } from "storybook/test";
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
  syntheticTooWideFigures,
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
  robotoMediumLoaded,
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
  /** The descriptions of some Environments, by name; the others have none. */
  descriptions?: Readonly<Record<string, string>>;
  /** The Environments are still loading: the row draws its skeleton. */
  isLoading?: boolean;
}

function EnvironmentRow({ environments, viewport, descriptions, isLoading }: EnvironmentRowProps) {
  return (
    <div style={{ width: viewport - PAGE_CHROME_PX }}>
      <HorizontalEnvironmentFlow
        stages={stagesOf(environments, descriptions)}
        selectedEnvironment={environments[0]}
        input={RECORDED.input}
        clusterName={PAGE.params.clusterName}
        isLoading={isLoading}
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

const CARD_PX = 208;
/** The most a card widens for its figures line; past it the key chip wraps under C and H. */
const WIDEST_CARD_PX = 320;

/** The left and right edges of an element's content box, inside its border and padding, in viewport coordinates. */
function contentEdgesOf(element: HTMLElement): { left: number; right: number } {
  const style = getComputedStyle(element);
  const left = element.getBoundingClientRect().left + element.clientLeft;
  return {
    left: left + parseFloat(style.paddingLeft),
    right: left + element.clientWidth - parseFloat(style.paddingRight),
  };
}

async function expectNear(actual: number, expected: number): Promise<void> {
  await expect(actual).toBeGreaterThanOrEqual(expected - OVERFLOW_TOLERANCE_PX);
  await expect(actual).toBeLessThanOrEqual(expected + OVERFLOW_TOLERANCE_PX);
}

async function expectWidth(elements: readonly Element[], px: number): Promise<void> {
  for (const element of elements) {
    await expectNear(element.getBoundingClientRect().width, px);
  }
}

/** Every card but the `widened` one keeps a card's width, and all cards of the row share one height. */
async function expectCardSizes(canvasElement: HTMLElement, widened?: string): Promise<void> {
  const slots = slotsOf(canvasElement);
  await expectWidth(
    slots.filter((slot) => slot.dataset.environment !== widened),
    CARD_PX
  );
  const heights = slots.map((slot) => slot.getBoundingClientRect().height);
  await expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(OVERFLOW_TOLERANCE_PX);
}

async function expectEndsInsideCard(element: HTMLElement, canvasElement: HTMLElement, name: string): Promise<void> {
  const card = slotOf(canvasElement, name).firstElementChild;
  if (!(card instanceof HTMLElement)) throw new Error(`The slot of ${name} holds no card`);
  await expect(element.getBoundingClientRect().right).toBeLessThanOrEqual(
    contentEdgesOf(card).right + OVERFLOW_TOLERANCE_PX
  );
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

/** Dates in the long form of pt-BR ("30 de novembro de 2026"): beside the Clean chip, wider than a card has room for. */
function mockLongDates() {
  const spy = spyOn(Date.prototype, "toLocaleDateString").mockImplementation(function (this: Date) {
    return new Intl.DateTimeFormat("pt-BR", { dateStyle: "long" }).format(this);
  });
  return () => spy.mockRestore();
}

/** A reader whose dates are long: the Clean chip and its date wrap inside qa's card, which keeps its width. */
export const CleanLongDateSynthetic: Story = {
  decorators: seeded(syntheticClean),
  beforeEach: mockLongDates,
  play: async ({ canvasElement }) => {
    const qa = await within(canvasElement).findByRole("link", { name: new RegExp(`^Clean, .+, qa: ${CAPTION}$`) });
    await robotoMediumLoaded();

    await expect(qa).toHaveTextContent(/^Clean · \d+ de \S+ de \d{4}$/);
    await expectWidth(slotsOf(canvasElement), CARD_PX);
    await expect(qa.scrollWidth).toBeLessThanOrEqual(qa.clientWidth);
    await expectEndsInsideCard(qa, canvasElement, "qa");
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
    await expectWidth(slotsOf(canvasElement), CARD_PX);
  },
};

/** While the Environments load, the row draws skeleton cards of a card's width at the left of the row. */
export const LoadingEnvironments: Story = {
  args: { viewport: 1920, isLoading: true },
  decorators: seeded(RECORDED),
  play: async ({ canvasElement }) => {
    // The skeleton cards are the parts of the row hidden from assistive technology.
    const skeletons = Array.from(scrollerOf(canvasElement).querySelectorAll("[aria-hidden='true']"));

    await expect(skeletons.length).toBeGreaterThan(0);
    await expectWidth(skeletons, CARD_PX);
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
 * At 1920 px the four cards fit, each at a card's width: the row does not stretch them, so the free width stays at its
 * right end.
 */
export const DataAt1920: Story = {
  args: { viewport: 1920 },
  decorators: seeded(RECORDED),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(blockLinks(canvas)).toHaveLength(DEMO.length));
    const scroller = scrollerOf(canvasElement);

    await expect(scroller.scrollWidth - scroller.clientWidth).toBeLessThanOrEqual(OVERFLOW_TOLERANCE_PX);
    await expectCardSizes(canvasElement);
    // The connectors and the cards follow one another from the row's left edge; what is left of the row is after them.
    const row = contentEdgesOf(scroller);
    let end = row.left;
    for (const item of Array.from(scroller.children, (child) => child.getBoundingClientRect())) {
      await expectNear(item.left, end);
      end = item.right;
    }
    await expect(row.right - end).toBeGreaterThan(OVERFLOW_TOLERANCE_PX);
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

/**
 * The four-digit figures of prod do not fit on one line in a card of 208 px: prod's card widens until they do, and the
 * other cards keep their width.
 */
export const FourDigitSynthetic: Story = {
  decorators: seeded(syntheticFourDigit),
  play: async ({ canvasElement }) => {
    const prod = await within(canvasElement).findByRole("link", {
      name: new RegExp(`^C 1284 H 1402 112\\+, .+, prod: ${CAPTION}$`),
    });
    await robotoMediumLoaded();
    const critical = within(prod).getByText("1284").getBoundingClientRect();
    const high = within(prod).getByText("1402").getBoundingClientRect();
    const key = within(prod).getByText("112+").getBoundingClientRect();
    const { width } = slotOf(canvasElement, "prod").getBoundingClientRect();

    // One line, no wider than it needs: the key chip ends where the block does.
    await expect(high.top).toBeLessThan(critical.bottom);
    await expect(key.top).toBeLessThan(critical.bottom);
    await expectNear(key.right, prod.getBoundingClientRect().right);
    await expect(width).toBeGreaterThan(CARD_PX + OVERFLOW_TOLERANCE_PX);
    await expect(width).toBeLessThanOrEqual(WIDEST_CARD_PX);
    await expectCardSizes(canvasElement, "prod");
  },
};

/** prod's figures do not fit on one line even in the widest card: its card stops there, and the key chip wraps. */
export const TooWideFiguresSynthetic: Story = {
  decorators: seeded(syntheticTooWideFigures),
  play: async ({ canvasElement }) => {
    const prod = await within(canvasElement).findByRole("link", {
      name: new RegExp(`^C 128402513 H 140264377 112000000\\+, .+, prod: ${CAPTION}$`),
    });
    await robotoMediumLoaded();
    const critical = within(prod).getByText("128402513").getBoundingClientRect();
    const high = within(prod).getByText("140264377").getBoundingClientRect();
    const key = within(prod).getByText("112000000+").getBoundingClientRect();

    await expect(high.top).toBeLessThan(critical.bottom);
    await expect(key.top).toBeGreaterThan(critical.bottom);
    await expectWidth([slotOf(canvasElement, "prod")], WIDEST_CARD_PX);
    await expectCardSizes(canvasElement, "prod");
  },
};

const LONG_NAME = "performance-regression-eu";
/** A description of more than two lines at a card's width, which opens with a word wider than the card. */
const LONG_DESCRIPTION =
  "registry.example.com/platform/performance-regression runs the nightly suites against the integration build.";

/**
 * Two Environments at 1920 px: the cards keep their width at the left of the row. A name longer than the card is cut
 * with an ellipsis, clear of the health dot, and keeps its full text as the link's name; a long description wraps, also
 * inside a word, and is clamped. The long name is not in the recording, so its block is the No scan data chip: only the name and the
 * description could widen its card.
 */
export const LongNameAndDescription: Story = {
  args: { environments: ["dev", LONG_NAME], viewport: 1920, descriptions: { [LONG_NAME]: LONG_DESCRIPTION } },
  decorators: seeded(RECORDED),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(blockLinks(canvas)).toHaveLength(2));

    await expectCardSizes(canvasElement);
    const name = canvas.getByRole("link", { name: LONG_NAME });
    await expectEndsInsideCard(name, canvasElement, LONG_NAME);
    await expect(name.scrollWidth).toBeGreaterThan(name.clientWidth);
    await expect(name).not.toHaveAttribute("title");
    // The health dot is the one part of the card coloured inline.
    const dot = slotOf(canvasElement, LONG_NAME).querySelector("[style*='background-color']");
    await expect(name.getBoundingClientRect().right).toBeLessThanOrEqual(dot?.getBoundingClientRect().left ?? 0);
    const description = canvas.getByText(LONG_DESCRIPTION);
    await expect(description.scrollWidth).toBeLessThanOrEqual(description.clientWidth);
    await expect(description.scrollHeight).toBeGreaterThan(description.clientHeight);
  },
};

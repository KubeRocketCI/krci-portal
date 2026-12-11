import { NO_FINDING_COUNTS as NONE, TRIAGED_RUNTIME_SCAN_LIMIT, type DefectDojoSeverity } from "@my-project/shared";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { withAppProviders } from "@sb/index";
import { useRef, type MouseEvent, type ReactNode } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { isPlainClick, REVEAL_SCROLL_MARGIN_CLASS, revealElement } from "@/core/utils/reveal";
import { cn } from "@/core/utils/classname";
import { formatCount } from "@/core/utils/format/count";
import { VulnerabilityProgressBar } from "../../pages/sca/components/shared/VulnerabilityProgressBar";
import { SECRETS_TRUNCATED_NOTE } from "../defectdojo/constants";
import { levelCaption } from "../defectdojo/copy";
import { uploadDate } from "../defectdojo/utils";
import {
  namespaceExposedSecretsTarget,
  namespaceVulnerabilitiesTarget,
  projectFindingsTarget,
} from "../defectdojo/ListLinks/targets";
import { expectNoUnderline } from "../defectdojo/__fixtures__/plays";
import { SecretsChip } from "../defectdojo/SecretsChip";
import { SecurityStatus, type SecurityStatusProps } from "../defectdojo/SecurityStatus";
import type { SecurityStatusValue } from "../defectdojo/SecurityStatus/types";
import { SeverityCountsRow } from "../defectdojo/SeverityCountsRow";
import {
  HIGH_VOLUME_BAR_WIDTHS,
  HIGH_VOLUME_COUNTS as HIGH_VOLUME,
  HIGH_VOLUME_SECRETS,
  TESTBED_COUNTS as TESTBED,
  TESTBED_SECRETS,
} from "./__fixtures__/severityCounts";
import { tokenColors } from "./__fixtures__/tokenColors";
import { CHIP_TOOLTIP_DELAY_MS } from "./chip";
import { CHIP_LINK_CLASS, PLAIN_CHIP_LINKS_CLASS } from "./chipLink";
import { BarLegend, SeverityBar } from "./SeverityBar";
import { VERDICT_SWATCH_CLASS, verdictSegments } from "./SeverityBar/segments";
import { SeverityCountBadge } from "./SeverityCountBadge";
import { StackedProgressBar } from "./StackedProgressBar";

const UPLOAD = "2026-12-01T10:52:00Z";
/** The date as the browser prints it, "Dec 1, 2026" in en-US. */
const DATE = uploadDate(UPLOAD);
const CAPTION = levelCaption("runtime", "all containers of krci-demo-dev");
const SUBJECT = "this Environment";
const PLACE = { cluster: "in-cluster", namespace: "krci-demo-dev" };

const vulnerabilitiesFor = (severity: DefectDojoSeverity) =>
  namespaceVulnerabilitiesTarget({
    clusterName: "in-cluster",
    place: PLACE,
    filters: { severity },
    linkLabel: "vulnerabilities of krci-demo-dev",
  });
const SECRETS_TARGET = namespaceExposedSecretsTarget({
  clusterName: "in-cluster",
  place: PLACE,
  linkLabel: "exposed secrets of krci-demo-dev",
});
const FINDINGS_TARGET = projectFindingsTarget({
  clusterName: "in-cluster",
  namespace: "krci",
  project: "test-go-app",
  environment: { cdPipeline: "demo", stage: "dev" },
  linkLabel: "security findings of test-go-app in demo / dev",
});

const meta = {
  title: "Security/Shared parts",
  decorators: [withAppProviders()],
  parameters: {
    layout: "fullscreen",
    a11y: { test: "error", config: { rules: [{ id: "label-content-name-mismatch", enabled: true }] } },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

function Surface({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn("bg-card text-card-foreground space-y-3 rounded-lg border p-5", className)}>
      <h2 className="text-sm font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Page({ children }: { children: ReactNode }) {
  return <div className="bg-background text-foreground space-y-6 p-6">{children}</div>;
}

const ROW = "flex flex-wrap items-center gap-3";

const STATES: { key: string; word: string; value: SecurityStatusValue; props?: Partial<SecurityStatusProps> }[] = [
  { key: "data", word: "Critical 3", value: { state: "data", counts: TESTBED, secrets: TESTBED_SECRETS } },
  { key: "data-secrets-only", word: "2 secrets", value: { state: "data", counts: NONE, secrets: TESTBED_SECRETS } },
  { key: "data-nothing-active", word: "Clean", value: { state: "data", counts: NONE } },
  { key: "clean-with-date", word: "Clean", value: { state: "clean", lastUpload: UPLOAD }, props: { showDate: true } },
  { key: "no-scan-data", word: "No scan data", value: { state: "noScanData" } },
  { key: "not-running", word: "Not running", value: { state: "notRunning" } },
  { key: "not-connected", word: "Not connected", value: { state: "notConfigured" } },
  { key: "unreachable", word: "Unreachable", value: { state: "unreachable" }, props: { onRetry: () => undefined } },
  {
    key: "failed-to-load",
    word: "Failed to load",
    value: { state: "loadFailed", message: "Forbidden: stages is not allowed" },
    props: { onRetry: () => undefined },
  },
];

export const StatusStates: Story = {
  render: () => (
    <Page>
      {(["sm", "md"] as const).map((size) => (
        <Surface key={size} title={`Status element, ${size === "sm" ? "20 px" : "24 px"}`}>
          <div className={ROW}>
            {STATES.map(({ key, value, props }) => (
              <div key={key} data-testid={`${size}-${key}`}>
                <SecurityStatus
                  value={value}
                  caption={CAPTION}
                  level="runtime"
                  subject={SUBJECT}
                  size={size}
                  {...props}
                />
              </div>
            ))}
            <SecurityStatus value={{ state: "loading" }} level="runtime" subject={SUBJECT} size={size} />
          </div>
        </Surface>
      ))}
    </Page>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const size of ["sm", "md"]) {
      for (const { key, word } of STATES) {
        const element = canvas.getByTestId(`${size}-${key}`);
        await expect(element).toHaveTextContent(word);
        await expect(element.querySelector("svg")).not.toBeNull();
      }
    }
    await expect(canvas.getAllByRole("status", { name: "Loading security status" })).toHaveLength(2);
  },
};

/** A tooltip that shows within half the pointer delay opened on focus, at once. */
function tooltipStory(value: SecurityStatusValue, lines: string[], props: Partial<SecurityStatusProps> = {}): Story {
  return {
    render: () => (
      <Page>
        <Surface title="Focus the element: its tooltip">
          <SecurityStatus value={value} caption={CAPTION} level="runtime" subject={SUBJECT} {...props} />
        </Surface>
      </Page>
    ),
    play: async ({ canvasElement }) => {
      const trigger = canvasElement.querySelector<HTMLElement>("[tabindex='0']");
      await expect(trigger).not.toBeNull();
      trigger?.focus();
      const tooltip = await waitFor(() => within(document.body).getByRole("tooltip"), {
        timeout: CHIP_TOOLTIP_DELAY_MS.card / 2,
      });
      await expect(tooltip.textContent).toBe(lines.join(""));
      await expect(tooltip.textContent).not.toContain(CAPTION);
    },
  };
}

export const TooltipDataBothKinds = tooltipStory(
  { state: "data", counts: TESTBED, secrets: TESTBED_SECRETS, lastUpload: UPLOAD },
  [
    "Vulnerabilities: Critical 3 · High 4 · Medium 4 · Low 1 · Info 21",
    "Exposed secrets: Critical 1 · High 1",
    `Last upload ${DATE}`,
  ]
);

export const TooltipDataVulnerabilitiesOnly = tooltipStory(
  { state: "data", counts: { ...NONE, High: 2, Medium: 1, Info: 4 }, lastUpload: UPLOAD },
  ["Vulnerabilities: High 2 · Medium 1 · Info 4", `Last upload ${DATE}`]
);

export const TooltipDataSecretsWithoutSeverity = tooltipStory(
  { state: "data", counts: { ...NONE, High: 2, Medium: 1 }, secretsTotal: 1 },
  ["Vulnerabilities: High 2 · Medium 1", "Exposed secrets: 1"]
);

export const TooltipDataNoSecretsScan = tooltipStory(
  { state: "data", counts: { ...NONE, High: 2, Medium: 1 }, secrets: null },
  ["Vulnerabilities: High 2 · Medium 1", "Exposed secrets: no scan data"]
);

export const TooltipDataSecretsOnly = tooltipStory({ state: "data", counts: NONE, secrets: TESTBED_SECRETS }, [
  "Vulnerabilities: none active",
  "Exposed secrets: Critical 1 · High 1",
]);

export const TooltipDataSecretsNoVulnerabilityReport = tooltipStory(
  { state: "data", counts: null, secrets: TESTBED_SECRETS },
  ["Vulnerabilities: no scan data", "Exposed secrets: Critical 1 · High 1"]
);

export const TooltipDataSecretsTruncated = tooltipStory(
  { state: "data", counts: NONE, secrets: { ...NONE, High: TRIAGED_RUNTIME_SCAN_LIMIT }, secretsTruncated: true },
  [
    "Vulnerabilities: none active",
    `Exposed secrets: High ${formatCount(TRIAGED_RUNTIME_SCAN_LIMIT)}`,
    SECRETS_TRUNCATED_NOTE,
  ]
);

export const TooltipDataWhereByKind = tooltipStory(
  { state: "data", counts: TESTBED, secrets: TESTBED_SECRETS },
  [
    "Vulnerabilities: Critical 3 · High 4 · Medium 4 · Low 1 · Info 21",
    "Exposed secrets: Critical 1 · High 1 in demo / qa",
  ],
  { whereByKind: { secrets: "in demo / qa" } }
);

export const TooltipClean = tooltipStory({ state: "clean", lastUpload: UPLOAD }, [
  `No active findings · Last upload ${DATE}`,
]);

export const TooltipNoScanData = tooltipStory({ state: "noScanData" }, [
  "The security operator has not reported Runtime findings for this Environment.",
]);

export const TooltipNotRunning = tooltipStory({ state: "notRunning" }, [
  "Findings of stopped containers are not counted.",
]);

export const TooltipNotConnected = tooltipStory({ state: "notConfigured" }, ["DefectDojo is not connected."]);

export const TooltipUnreachable = tooltipStory({ state: "unreachable" }, ["DefectDojo is unreachable."], {
  onRetry: () => undefined,
});

export const TooltipFailedToLoad = tooltipStory(
  { state: "loadFailed", message: "Forbidden: stages is not allowed" },
  ["Forbidden: stages is not allowed"],
  { onRetry: () => undefined }
);

export const StatusLinked: Story = {
  render: () => (
    <Page>
      <Surface title="One link around both chips">
        <SecurityStatus
          value={{ state: "data", counts: { ...NONE, High: 2, Medium: 1 }, secretsTotal: 1 }}
          caption={CAPTION}
          level="runtime"
          subject={SUBJECT}
          link={FINDINGS_TARGET}
        />
      </Surface>
    </Page>
  ),
  play: async ({ canvasElement }) => {
    const links = within(canvasElement).getAllByRole("link");
    await expect(links).toHaveLength(1);
    await expect(links[0]).toHaveAccessibleName(
      `${CAPTION}: High 2, 1 secret, security findings of test-go-app in demo / dev`
    );
    await expect(links[0]).not.toHaveAttribute("title");
  },
};

export const CountRows: Story = {
  render: () => (
    <Page>
      <Surface title="Default">
        <SeverityCountsRow counts={TESTBED} label="Runtime findings of krci-demo-dev" />
      </Surface>
      <Surface title="only Critical and High, labelStyle initial, activeOnly false">
        <div data-testid="c-and-h">
          <SeverityCountsRow
            counts={{ ...NONE, Critical: 4, High: 4 }}
            label="Critical and High of demo / dev"
            only={["Critical", "High"]}
            labelStyle="initial"
          />
        </div>
        <SeverityCountsRow counts={NONE} label="Critical and High of demo / qa" only={["Critical", "High"]} />
      </Surface>
      <Surface title="labelStyle name, linkFor">
        <SeverityCountsRow
          counts={TESTBED}
          label="Runtime findings of krci-demo-dev"
          labelStyle="name"
          linkFor={vulnerabilitiesFor}
        />
      </Surface>
    </Page>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("c-and-h").textContent?.replace(/\s+/g, " ").trim()).toBe("C 4 H 4");
    await expect(canvas.getByRole("link", { name: "Critical 3, vulnerabilities of krci-demo-dev" })).toBeVisible();
  },
};

/** `TESTBED_SECRETS` totals 2 secrets, `HIGH_VOLUME_SECRETS` 10. */
export const SecretsChips: Story = {
  render: () => (
    <Page>
      <Surface title="Exposed secrets">
        <div className={ROW}>
          <SecretsChip secrets={TESTBED_SECRETS} />
          <SecretsChip secrets={HIGH_VOLUME_SECRETS} />
          <SecretsChip secrets={{ ...NONE, Low: 1 }} />
          <SecretsChip secrets={2} />
          <SecretsChip secrets={TESTBED_SECRETS} display="compact" />
          <SecretsChip secrets={{ ...NONE, High: TRIAGED_RUNTIME_SCAN_LIMIT }} truncated />
          <SecretsChip secrets={null} />
          <SecretsChip secrets={NONE} />
          <SecretsChip secrets={TESTBED_SECRETS} size="md" link={SECRETS_TARGET} />
        </div>
      </Surface>
    </Page>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByText("2 secrets")).toHaveLength(3);
    await expect(canvas.getByText("10 secrets")).toBeVisible();
    await expect(canvas.getByText("1 secret")).toBeVisible();
    await expect(canvas.getByText(`${TRIAGED_RUNTIME_SCAN_LIMIT}+ secrets`)).toBeVisible();
    await expect(canvas.getByRole("img", { name: "2 exposed secrets" })).toBeVisible();
    await expect(canvas.getByRole("img", { name: "Exposed secrets: no scan data" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "2 secrets, exposed secrets of krci-demo-dev" })).toBeVisible();
  },
};

export const Bars: Story = {
  render: () => (
    <Page>
      <Surface title="Thin, 8 px">
        <SeverityBar counts={TESTBED} caption={CAPTION} />
      </Surface>
      <Surface title="Thin dense, 4 px, on the scale of the largest total of a list">
        <SeverityBar
          counts={TESTBED}
          caption={`${CAPTION}, krci-demo-dev`}
          form="dense"
          only={["Critical", "High"]}
          max={8}
        />
        <SeverityBar counts={{ ...NONE, Critical: 1 }} caption={`${CAPTION}, krci-demo-qa`} form="dense" max={8} />
      </Surface>
      <Surface title="Tall, 28 px, the label rule">
        <SeverityBar counts={TESTBED} caption={CAPTION} form="tall" />
      </Surface>
      <Surface title="Verdict bar: No scan data and Not running stay outside">
        <StackedProgressBar
          segments={verdictSegments({ ...NONE, Critical: 1, High: 2, Clean: 3, "No scan data": 2, "Not running": 0 })}
          total={6}
          form="thin"
          caption="Code · default branch of each project"
        />
        <BarLegend
          withValues
          items={[
            { label: "Critical", swatchClassName: VERDICT_SWATCH_CLASS.Critical, value: 1 },
            { label: "High", swatchClassName: VERDICT_SWATCH_CLASS.High, value: 2 },
            { label: "Clean", swatchClassName: VERDICT_SWATCH_CLASS.Clean, value: 3 },
            { label: "No scan data", swatchClassName: VERDICT_SWATCH_CLASS["No scan data"], value: 2 },
          ]}
        />
      </Surface>
      <Surface title="SCA caller on the defaults">
        <div data-testid="sca">
          <VulnerabilityProgressBar critical={3} high={4} medium={4} low={1} unassigned={21} total={33} />
        </div>
      </Surface>
      <Surface title="SCA caller, parts narrower than their figures">
        <div className="w-80">
          <VulnerabilityProgressBar critical={3} high={1200} medium={7} low={790} unassigned={2} total={2002} />
        </div>
      </Surface>
    </Page>
  ),
  play: async ({ canvasElement }) => {
    const sca = within(canvasElement).getByTestId("sca").firstElementChild as HTMLElement;
    const style = getComputedStyle(sca);
    await expect(style.height).toBe("24px");
    await expect(style.borderTopWidth).toBe("1px");
    await expect(getComputedStyle(sca.firstElementChild as HTMLElement).columnGap).toBe("normal");
    await expect(sca.querySelector("a")).toBeNull();
    // White is under 4.5:1 on the High and Medium fills in both themes: their counts print in the label colors.
    for (const [title, token] of [
      ["High: 4", "high"],
      ["Medium: 4", "medium"],
    ] as const) {
      const block = sca.querySelector(`[title="${title}"]`) as HTMLElement;
      await expect(getComputedStyle(block).backgroundColor).toBe(
        tokenColors(canvasElement, `bg-severity-${token}`).backgroundColor
      );
      await expect(getComputedStyle(block.querySelector("span") as HTMLElement).color).toBe(
        tokenColors(canvasElement, `text-severity-${token}-foreground`).color
      );
    }
  },
};

/** `TESTBED`: Critical 3, High 4, Medium 4, Low 1, Info 21. */
export const LinkedBar: Story = {
  render: () => (
    <Page>
      <Surface title="Linked: each block opens the Vulnerabilities list with its severity">
        <SeverityBar counts={TESTBED} caption={CAPTION} form="tall" linkFor={vulnerabilitiesFor} />
      </Surface>
    </Page>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("img")).not.toBeInTheDocument();
    const group = canvas.getByRole("group", {
      name: `${CAPTION}: Critical 3, High 4, Medium 4, Low 1, Info 21`,
    });
    const links = within(group).getAllByRole("link");
    await expect(links).toHaveLength(5);
    for (const link of links) {
      const text = link.textContent ?? "";
      await expect(link.getAttribute("aria-label")?.startsWith(text)).toBe(true);
      await expect(link.getAttribute("aria-label")).toMatch(/, vulnerabilities of krci-demo-dev$/);
    }
    (document.activeElement as HTMLElement | null)?.blur();
    for (const link of links) {
      await userEvent.tab();
      await expect(link).toHaveFocus();
    }
  },
};

/** `TESTBED`: Critical 3, High 4, Medium 4, Low 1, Info 21. */
export const StaticBar: Story = {
  render: () => (
    <Page>
      <Surface title="Static, thin">
        <SeverityBar counts={TESTBED} caption={CAPTION} />
      </Surface>
      <Surface title="tooltip false">
        <SeverityBar counts={TESTBED} caption={`${CAPTION} (no tooltip)`} tooltip={false} />
      </Surface>
      <Surface title="decorative, inside a link">
        <a href="#card" data-testid="card-link" aria-label={`${CAPTION}: Critical 3, High 4`} className="block">
          <SeverityBar counts={TESTBED} caption={CAPTION} decorative />
        </a>
      </Surface>
    </Page>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const bar = canvas.getByRole("img", { name: `${CAPTION}: Critical 3, High 4, Medium 4, Low 1, Info 21` });
    await expect(bar).toHaveAttribute("tabindex", "0");
    await expect(bar).toHaveTextContent("");
    await expect(bar).toHaveStyle({ gap: "2px" });
    const quiet = canvas.getByRole("img", { name: /\(no tooltip\)/ });
    await expect(quiet).not.toHaveAttribute("tabindex");
    const hidden = canvas.getByTestId("card-link").querySelector("[aria-hidden='true']");
    await expect(hidden).not.toBeNull();
    await expect(hidden).not.toHaveAttribute("role");
    await expect(hidden).not.toHaveAttribute("aria-label");
    await expect(hidden).not.toHaveAttribute("tabindex");
  },
};

/** `HIGH_VOLUME` holds Critical 212 of 4,800: at the narrow widths of `HIGH_VOLUME_BAR_WIDTHS` its block sits on its floor. */
export const HighVolumeBars: Story = {
  render: () => (
    <Page>
      {HIGH_VOLUME_BAR_WIDTHS.map(({ width }) => (
        <Surface key={width} title={`${width} px`} className="w-fit">
          <div style={{ width }} data-testid={`high-volume-${width}`}>
            <SeverityBar counts={HIGH_VOLUME} caption={`${CAPTION} at ${width} px`} form="tall" />
          </div>
        </Surface>
      ))}
    </Page>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const { width, critical } of HIGH_VOLUME_BAR_WIDTHS) {
      const bar = within(canvas.getByTestId(`high-volume-${width}`)).getByRole("img");
      const [criticalBlock, highBlock] = Array.from(bar.children) as HTMLElement[];
      await waitFor(() => expect(criticalBlock).toHaveTextContent("C 212"));
      await expect(highBlock).toHaveTextContent("High 1,604");
      await expect(Math.abs(criticalBlock.getBoundingClientRect().width - critical)).toBeLessThanOrEqual(1);
    }
  },
};

/** `ownClass` goes on each link element; a count row takes no class for its links, so it is left out then. */
function LinkedParts({ ownClass }: { ownClass?: string }) {
  return (
    <div className={ROW}>
      <SeverityCountBadge
        count={3}
        severity="Critical"
        label="Critical"
        tone="solid"
        size="sm"
        link={vulnerabilitiesFor("Critical")}
        className={ownClass}
      />
      {ownClass ? null : (
        <SeverityCountsRow counts={TESTBED} label="Runtime findings of krci-demo-dev" linkFor={vulnerabilitiesFor} />
      )}
      <SecurityStatus
        value={{ state: "data", counts: TESTBED, secrets: TESTBED_SECRETS }}
        caption={CAPTION}
        level="runtime"
        subject={SUBJECT}
        link={FINDINGS_TARGET}
        className={ownClass}
      />
      <SecretsChip secrets={TESTBED_SECRETS} link={SECRETS_TARGET} className={ownClass} />
    </div>
  );
}

export const ChipLinks: Story = {
  render: () => (
    <Page>
      <Surface title="Inside a container that sets PLAIN_CHIP_LINKS_CLASS: no underline, at rest or on hover">
        <div className={PLAIN_CHIP_LINKS_CLASS} data-case="container">
          <LinkedParts />
        </div>
      </Surface>
      <Surface title="The class on the link itself">
        <div data-case="own">
          <LinkedParts ownClass={PLAIN_CHIP_LINKS_CLASS} />
          <a
            href="#demo-dev"
            className={cn(CHIP_LINK_CLASS, PLAIN_CHIP_LINKS_CLASS, "mt-3 inline-flex rounded-md")}
            aria-label={`C 3 H 4 2, Critical 3, High 4, Medium 4, Low 1, Info 21, Exposed secrets: 2, dev: ${CAPTION}`}
          >
            <span aria-hidden className="flex items-center gap-3">
              <SeverityCountsRow counts={TESTBED} label="Critical and High" only={["Critical", "High"]} />
              <SecretsChip secrets={2} display="compact" />
            </span>
          </a>
        </div>
      </Surface>
      <Surface title="Neither, as in a table: underline on hover">
        <div data-case="table">
          <LinkedParts />
        </div>
      </Surface>
    </Page>
  ),
  play: async ({ canvasElement }) => {
    for (const area of canvasElement.querySelectorAll<HTMLElement>("[data-case]")) {
      for (const link of area.querySelectorAll<HTMLElement>("a")) {
        await expect(getComputedStyle(link).cursor).toBe("pointer");
        await expect(link).not.toHaveAttribute("title");
        if (area.dataset.case === "table") continue;
        await expectNoUnderline(link);
      }
    }
  },
};

/** The region starts below 900 px of page, so a reveal scrolls the page; the table is 2,400 px wide. */
function RevealInSidewaysTable() {
  const region = useRef<HTMLDivElement>(null);
  const reveal = (axis: "vertical" | "both") => (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainClick(event)) return;
    event.preventDefault();
    revealElement(region.current, { axis, block: "start" });
  };

  return (
    <div className="bg-background text-foreground">
      <div className="fixed inset-x-0 top-0 z-20 h-(--header-height) bg-(--primary-dark)" data-testid="fixed-header" />
      <div className="space-y-4 px-6 pt-(--header-height)">
        <div className="flex h-[900px] items-start gap-4 pt-4">
          <a
            href="#region"
            className="text-foreground underline"
            onClick={reveal("vertical")}
            data-testid="reveal-vertical"
          >
            Reveal vertically
          </a>
          <a href="#region" className="text-foreground underline" onClick={reveal("both")} data-testid="reveal-both">
            Reveal on both axes
          </a>
        </div>
        <div
          className="overflow-x-auto rounded-lg border"
          data-testid="table-scroller"
          role="region"
          aria-label="A table that scrolls sideways"
          tabIndex={0}
        >
          <table style={{ width: 2400 }} className="text-sm">
            <tbody>
              <tr>
                <td className="p-3" style={{ width: 1200 }}>
                  A row of the table
                </td>
                <td className="p-3">
                  <div
                    ref={region}
                    id="region"
                    data-testid="region"
                    className={cn("bg-muted h-64 w-[600px] rounded-md border p-3", REVEAL_SCROLL_MARGIN_CLASS)}
                  >
                    The expanded view of the row
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="h-[1200px]" />
      </div>
    </div>
  );
}

export const RevealInATableThatScrollsSideways: Story = {
  render: () => <RevealInSidewaysTable />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = canvas.getByTestId("table-scroller");
    table.scrollLeft = 300;
    const left = table.scrollLeft;

    await userEvent.click(canvas.getByTestId("reveal-vertical"));

    await waitFor(() => expect(canvas.getByTestId("region")).toHaveClass("ring-2"));
    await waitFor(() => expect(window.scrollY).toBeGreaterThan(0));
    await expect(table.scrollLeft).toBe(left);

    await userEvent.click(canvas.getByTestId("reveal-both"));
    await waitFor(() => expect(table.scrollLeft).not.toBe(left));
  },
};

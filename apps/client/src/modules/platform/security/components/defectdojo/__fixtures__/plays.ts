import type { DefectDojoSeverity } from "@my-project/shared";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { formatCount } from "@/core/utils/format/count";

type Scope = ReturnType<typeof within>;

export const group = (scope: Scope, name: string): Scope => within(scope.getByRole("group", { name }));

/** The accessible name of a severity tile: the severity and its count. */
export const tileName = (severity: DefectDojoSeverity, count: number) => `${severity} ${formatCount(count)}`;

export const stagePath = (namespace: string, cdPipeline: string, stage: string) =>
  `/c/in-cluster/cdpipelines/${namespace}/${cdPipeline}/stages/${stage}`;

export const codebasePath = (namespace: string, codebase: string) => `/c/in-cluster/projects/${namespace}/${codebase}`;

export const bodyRows = (table: Scope): HTMLElement[] => table.getAllByRole("row").slice(1);

export const buttonLabels = (scope: Scope): (string | null)[] =>
  scope.getAllByRole("button").map((button: HTMLElement) => button.textContent);

/** Focus opens a tooltip at once: it holds each of `lines`, and closes when the trigger loses focus. */
export async function expectTooltipOnFocus(trigger: HTMLElement, lines: readonly (string | RegExp)[]): Promise<void> {
  trigger.focus();
  const tooltip = await waitFor(() => within(document.body).getByRole("tooltip"));
  for (const line of lines) {
    await expect(tooltip).toHaveTextContent(line);
  }
  trigger.blur();
  await waitFor(() => expect(within(document.body).queryByRole("tooltip")).not.toBeInTheDocument());
}

/** No element of `root` is underlined: the computed `text-decoration-line` of it and of each descendant is none. */
export async function expectNoUnderline(root: HTMLElement): Promise<void> {
  for (const element of [root, ...Array.from(root.querySelectorAll<HTMLElement>("*"))]) {
    await expect(getComputedStyle(element).textDecorationLine).toBe("none");
  }
}

/** Before measuring text: the medium face of the bundled Roboto, which the chips use, loads after the render. */
export const robotoMediumLoaded = () => document.fonts.load("500 12px Roboto");

export const FORBIDDEN_MESSAGE = "Kubernetes API request failed: 403 Forbidden. stages is forbidden for this user";

export const chipLabels = (group: HTMLElement): (string | null)[] =>
  within(group)
    .getAllByRole("img")
    .map((chip: HTMLElement) => chip.getAttribute("aria-label"));

/** A control of the filter bar by its label: the search box is a textbox, every select and combobox a combobox. */
export const barControl = (scope: Scope, label: string): HTMLElement =>
  label === "Search" ? scope.getByRole("textbox", { name: label }) : scope.getByRole("combobox", { name: label });

/** The bar of Vulnerabilities: the severity is pressed on a tile, so the bar has no Severity control. */
export const RUNTIME_BAR_LABELS = ["Search", "Level", "Namespace", "State"];
export const PROJECT_BAR_LABELS = ["Search", "Level", "Project", "State"];
/** The bar of Exposed Secrets: the tiles of its two sections are the Severity control. */
export const SECRET_BAR_LABELS = ["Namespace", "Project", "State"];

/** The State options of every level but Runtime. */
export const ALL_STATE_LABELS = ["Active", "Mitigated", "False positive", "Out of scope", "Risk accepted"];

/** The labels of the bar, in the order of the page (the label of Clear is blank). */
export const barLabels = (canvasElement: HTMLElement): string[] =>
  Array.from(canvasElement.querySelectorAll("label"), (label) => label.textContent?.trim() ?? "").filter(Boolean);

/** Opens a select or a combobox of the bar and picks the option with this name. */
export async function pickOption(canvasElement: HTMLElement, label: string, option: string): Promise<void> {
  await userEvent.click(barControl(within(canvasElement), label));
  await userEvent.click(await within(canvasElement.ownerDocument.body).findByRole("option", { name: option }));
}

/** The names of the options of a select or a combobox of the bar, in order; the list is closed again. */
export async function optionNames(canvasElement: HTMLElement, label: string): Promise<string[]> {
  const body = within(canvasElement.ownerDocument.body);
  await userEvent.click(barControl(within(canvasElement), label));
  const names = (await body.findAllByRole("option")).map((option) => option.textContent ?? "");
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(body.queryByRole("listbox")).not.toBeInTheDocument());
  return names;
}

/** The search of the URL as the filter left it: the wrappers of the filter render it for the play functions. */
export const urlSearch = (canvas: Scope): Record<string, unknown> =>
  JSON.parse(canvas.getByTestId("url-search").textContent ?? "null");

/** The text of a filter that matched nothing, in the EmptyList of a search: a dashed frame with an icon. */
export async function expectNoMatch(scope: Scope, text: string): Promise<void> {
  const frame = (await scope.findByText(text)).closest(".border-dashed");
  await expect(frame).toBeInTheDocument();
  await expect(frame?.querySelector("svg")).toBeInTheDocument();
}

/** Hovers the info button of the label of a bar control and waits for the text of its tooltip. */
export async function expectBarTooltip(canvasElement: HTMLElement, label: string, text: string): Promise<void> {
  const button = Array.from(canvasElement.querySelectorAll("label"))
    .find((element) => element.textContent?.trim() === label)
    ?.querySelector("button");
  if (!button) {
    throw new Error(`The label ${label} has no tooltip button`);
  }
  await userEvent.hover(button);
  await expect((await within(canvasElement.ownerDocument.body).findAllByText(text)).length).toBeGreaterThan(0);
  await userEvent.unhover(button);
}

/** Asserts that Clear is in the bar (`shown`) or absent from it. */
export const expectClear = async (canvas: Scope, shown: boolean): Promise<void> => {
  if (shown) {
    await expect(canvas.getByRole("button", { name: "Clear" })).toBeVisible();
  } else {
    await expect(canvas.queryByRole("button", { name: "Clear" })).not.toBeInTheDocument();
  }
};

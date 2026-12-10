import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TRPCContext } from "@/core/providers/trpc";
import { TestProviders } from "@/test/utils";
import { formatUnixTimestamp } from "@/core/utils/date-humanize";
import { queryClient } from "@/core/clients/queryClient";
import { itRunsEachStory } from "@/test/utils/stories";
import { CALLER_TOKEN } from "@/core/components/CallerToken/__fixtures__/callerToken";
import ConnectAssistantDialog from "./index";
import * as stories from "./view.stories";

vi.mock("@/core/components/CodeEditor/monaco", () => ({
  MonacoEditor: ({ value, height, language }: { value: string; height: string; language: string }) => (
    <pre data-height={height} data-language={language}>
      {value}
    </pre>
  ),
}));

const API_URL = "https://portal.example.com";

const query = vi.fn();
const writeText = vi.fn();
const dialogState = { open: true, closeDialog: vi.fn(), openDialog: vi.fn() };

const renderDialog = () =>
  render(
    <TestProviders queryClient={queryClient}>
      <TRPCContext.Provider value={{ auth: { assistantConnection: { query } } } as never}>
        <ConnectAssistantDialog props={{}} state={dialogState} />
      </TRPCContext.Provider>
    </TestProviders>
  );

describe("ConnectAssistantDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queryClient.clear();
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    writeText.mockResolvedValue(undefined);
  });

  it("shows one snippet for each host with the API address and no token value, and copies it with one click", async () => {
    query.mockResolvedValue({ apiUrl: API_URL, token: CALLER_TOKEN, tokenExpiresAt: Date.now() + 60 * 60_000 });
    renderDialog();
    await screen.findByRole("tab", { name: "Claude Code" });

    for (const host of ["Claude Code", "VS Code", "Codex"]) {
      await userEvent.click(screen.getByRole("tab", { name: host }));
      const snippet = screen.getByRole("tabpanel").querySelector("pre");
      expect(snippet).toHaveTextContent(`"${API_URL}"`);
      expect(snippet).toHaveTextContent("krci-mcp-server");
      expect(snippet).toHaveTextContent("KRCI_TOKEN");
      expect(snippet).not.toHaveTextContent(CALLER_TOKEN);

      await userEvent.click(screen.getByRole("button", { name: `Copy the ${host} snippet` }));

      expect(writeText).toHaveBeenLastCalledWith(snippet!.textContent);
    }
    expect(document.body).not.toHaveTextContent(CALLER_TOKEN);
  });

  it("shows each snippet in a read-only editor of one height, with the language of its file", async () => {
    query.mockResolvedValue({ apiUrl: API_URL, token: CALLER_TOKEN, tokenExpiresAt: Date.now() + 60 * 60_000 });
    renderDialog();
    await screen.findByRole("tab", { name: "Claude Code" });

    const editors = [];
    for (const host of ["Claude Code", "VS Code", "Codex"]) {
      await userEvent.click(screen.getByRole("tab", { name: host }));
      const editor = screen.getByRole("tabpanel").querySelector("pre")!;
      editors.push({ height: editor.dataset.height, language: editor.dataset.language });
    }

    expect(new Set(editors.map(({ height }) => height)).size).toBe(1);
    expect(editors.map(({ language }) => language)).toEqual(["json", "json", "ini"]);
  });

  it("Copy Token puts the session token on the clipboard and shows the expiry time of that token", async () => {
    const expiresAt = Date.now() + 60 * 60_000;
    query.mockResolvedValue({ apiUrl: API_URL, token: CALLER_TOKEN, tokenExpiresAt: expiresAt });
    renderDialog();

    expect(
      await screen.findByText(new RegExp(`The token expires in .+, at ${formatUnixTimestamp(expiresAt)}`))
    ).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Copy Token" }));

    expect(writeText).toHaveBeenCalledWith(CALLER_TOKEN);
  });

  it("shows an expired token, disables Copy Token and gets a new token on request", async () => {
    const expiredAt = Date.now() - 60_000;
    query.mockResolvedValueOnce({ apiUrl: API_URL, token: "expired-token", tokenExpiresAt: expiredAt });
    query.mockResolvedValueOnce({ apiUrl: API_URL, token: "new-token", tokenExpiresAt: Date.now() + 60_000 });
    renderDialog();

    expect(await screen.findByText(`The token expired at ${formatUnixTimestamp(expiredAt)}.`)).toBeVisible();
    expect(screen.getByRole("button", { name: "Copy Token" })).toBeDisabled();

    await userEvent.click(screen.getByRole("button", { name: "Get a new token" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "Copy Token" })).toBeEnabled());
    await userEvent.click(screen.getByRole("button", { name: "Copy Token" }));
    expect(writeText).toHaveBeenCalledWith("new-token");
  });

  it("shows a copy failure when the browser refuses the clipboard", async () => {
    query.mockResolvedValue({ apiUrl: API_URL, token: CALLER_TOKEN, tokenExpiresAt: Date.now() + 60_000 });
    writeText.mockRejectedValue(new Error("denied"));
    renderDialog();

    await userEvent.click(await screen.findByRole("button", { name: "Copy Token" }));

    expect(await screen.findByRole("button", { name: "Copy failed" })).toBeInTheDocument();
  });

  it("shows a copy failure in a page with no clipboard", async () => {
    query.mockResolvedValue({ apiUrl: API_URL, token: CALLER_TOKEN, tokenExpiresAt: Date.now() + 60_000 });
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    renderDialog();

    await userEvent.click(await screen.findByRole("button", { name: "Copy Token" }));

    expect(await screen.findByRole("button", { name: "Copy failed" })).toBeInTheDocument();
  });

  it("shows a failed read and reads again on request", async () => {
    query.mockRejectedValueOnce(new Error("Internal Server Error"));
    query.mockResolvedValueOnce({ apiUrl: API_URL, token: CALLER_TOKEN, tokenExpiresAt: Date.now() + 60_000 });
    renderDialog();

    expect(await screen.findByText("The Portal could not read your token.")).toBeVisible();
    expect(screen.queryByText("Internal Server Error")).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("tab", { name: "Claude Code" })).toBeVisible();
    expect(screen.queryByText("The Portal could not read your token.")).toBeNull();
  });
});

describe("ConnectAssistantView stories", () => {
  itRunsEachStory(stories);
});

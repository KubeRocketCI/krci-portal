import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TRPCContext } from "@/core/providers/trpc";
import { TestProviders } from "@/test/utils";
import { formatUnixTimestamp } from "@/core/utils/date-humanize";
import { queryClient } from "@/core/clients/queryClient";
import { itRunsEachStory } from "@/test/utils/stories";
import { kubeconfigWith } from "@/core/components/CallerToken/__fixtures__/callerToken";
import KubeConfigPreviewDialog from "./index";
import * as stories from "./view.stories";

vi.mock("@/core/components/CodeEditor", () => ({
  default: ({ content }: { content: object }) => <pre data-testid="kubeconfig">{JSON.stringify(content)}</pre>,
}));

const query = vi.fn();
const writeText = vi.fn();
const dialogState = { open: true, closeDialog: vi.fn(), openDialog: vi.fn() };

const renderDialog = () =>
  render(
    <TestProviders queryClient={queryClient}>
      <TRPCContext.Provider value={{ k8s: { kubeconfig: { query } } } as never}>
        <KubeConfigPreviewDialog props={{}} state={dialogState} />
      </TRPCContext.Provider>
    </TestProviders>
  );

describe("KubeConfigPreviewDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queryClient.clear();
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    writeText.mockResolvedValue(undefined);
  });

  it("Copy Token puts the token of the kubeconfig on the clipboard", async () => {
    const expiresAt = Date.now() + 10 * 60_000;
    query.mockResolvedValue(kubeconfigWith("id-token-of-the-kubeconfig", expiresAt));
    renderDialog();

    await userEvent.click(await screen.findByRole("button", { name: "Copy Token" }));

    expect(writeText).toHaveBeenCalledWith("id-token-of-the-kubeconfig");
    expect(screen.getByTestId("kubeconfig")).toHaveTextContent('"token":"id-token-of-the-kubeconfig"');
    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
  });

  it("Copy YAML puts the kubeconfig YAML with the token on the clipboard", async () => {
    query.mockResolvedValue(kubeconfigWith("id-token-of-the-kubeconfig", Date.now() + 60_000));
    renderDialog();

    await userEvent.click(await screen.findByRole("button", { name: "Copy YAML" }));

    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("token: id-token-of-the-kubeconfig\n"));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("current-context: in-cluster\n"));
    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
  });

  it("Copy YAML shows a copy failure in a page with no clipboard", async () => {
    query.mockResolvedValue(kubeconfigWith("token", Date.now() + 60_000));
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    renderDialog();

    await userEvent.click(await screen.findByRole("button", { name: "Copy YAML" }));

    expect(await screen.findByRole("button", { name: "Copy failed" })).toBeInTheDocument();
  });

  it("shows the expiry time that the server read from the token", async () => {
    const expiresAt = Date.now() + 10 * 60_000;
    query.mockResolvedValue(kubeconfigWith("token", expiresAt));
    renderDialog();

    expect(
      await screen.findByText(new RegExp(`The token expires in .+, at ${formatUnixTimestamp(expiresAt)}`))
    ).toBeVisible();
  });

  it("shows an expired token, disables Copy Token and gets a new token on request", async () => {
    const expiredAt = Date.now() - 60_000;
    query.mockResolvedValueOnce(kubeconfigWith("expired-token", expiredAt));
    query.mockResolvedValueOnce(kubeconfigWith("new-token", Date.now() + 10 * 60_000));
    renderDialog();

    expect(await screen.findByText(`The token expired at ${formatUnixTimestamp(expiredAt)}.`)).toBeVisible();
    expect(screen.getByRole("button", { name: "Copy Token" })).toBeDisabled();

    await userEvent.click(screen.getByRole("button", { name: "Get a new token" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "Copy Token" })).toBeEnabled());
    await userEvent.click(screen.getByRole("button", { name: "Copy Token" }));
    expect(writeText).toHaveBeenCalledWith("new-token");
  });

  it("turns to expired when the exp passes while the dialog is open", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const expiresAt = Date.now() + 2_000;
      query.mockResolvedValue(kubeconfigWith("token", expiresAt));
      renderDialog();
      expect(await screen.findByText(/The token expires in/)).toBeVisible();

      await act(() => vi.advanceTimersByTimeAsync(3_000));

      expect(screen.getByText(`The token expired at ${formatUnixTimestamp(expiresAt)}.`)).toBeVisible();
      expect(screen.getByRole("button", { name: "Copy Token" })).toBeDisabled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows that a token with no exp states no expiry time", async () => {
    query.mockResolvedValue(kubeconfigWith("service-account-token", null));
    renderDialog();

    expect(await screen.findByText("The token states no expiry time.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Copy Token" })).toBeEnabled();
  });

  it("reads the token again when the dialog opens again", async () => {
    query.mockResolvedValueOnce(kubeconfigWith("first-token", Date.now() + 60_000));
    query.mockResolvedValueOnce(kubeconfigWith("second-token", Date.now() + 60_000));
    const first = renderDialog();
    await screen.findByText(/first-token/);
    first.unmount();

    renderDialog();

    expect(await screen.findByText(/second-token/)).toBeInTheDocument();
  });

  it("shows a failed read and reads again on request", async () => {
    query.mockRejectedValueOnce(new Error("Internal Server Error"));
    query.mockResolvedValueOnce(kubeconfigWith("token-after-retry", Date.now() + 60_000));
    renderDialog();

    expect(await screen.findByText("The Portal could not read your kubeconfig.")).toBeVisible();
    expect(screen.queryByText("Internal Server Error")).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText(/token-after-retry/)).toBeInTheDocument();
  });
});

describe("KubeConfigPreviewView stories", () => {
  itRunsEachStory(stories);
});

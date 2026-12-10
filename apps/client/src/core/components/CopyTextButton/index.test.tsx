import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CopyTextButton } from "./index";

const setClipboard = (value: unknown) => Object.defineProperty(navigator, "clipboard", { value, configurable: true });

describe("CopyTextButton", () => {
  afterEach(() => setClipboard(undefined));

  it("puts the text on the clipboard and says so", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard({ writeText });
    render(<CopyTextButton text="token" label="Copy Token" />);

    await userEvent.click(screen.getByRole("button", { name: "Copy Token" }));

    expect(writeText).toHaveBeenCalledWith("token");
    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
  });

  it("shows the failure of the last copy, not an earlier success", async () => {
    const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("denied"));
    setClipboard({ writeText });
    render(<CopyTextButton text="token" label="Copy Token" />);
    await userEvent.click(screen.getByRole("button", { name: "Copy Token" }));
    await screen.findByRole("button", { name: "Copied" });

    await userEvent.click(screen.getByRole("button", { name: "Copied" }));

    expect(await screen.findByRole("button", { name: "Copy failed" })).toBeInTheDocument();
  });

  it("shows the label, not Copied, for a new text after a copy", async () => {
    setClipboard({ writeText: vi.fn().mockResolvedValue(undefined) });
    const { rerender } = render(<CopyTextButton text="old-token" label="Copy Token" />);
    await userEvent.click(screen.getByRole("button", { name: "Copy Token" }));
    await screen.findByRole("button", { name: "Copied" });

    rerender(<CopyTextButton text="new-token" label="Copy Token" />);

    expect(screen.getByRole("button", { name: "Copy Token" })).toBeInTheDocument();
  });

  it("shows the label again for a new text after a failed copy", async () => {
    setClipboard({ writeText: vi.fn().mockRejectedValue(new Error("denied")) });
    const { rerender } = render(<CopyTextButton text="expired-token" label="Copy Token" />);
    await userEvent.click(screen.getByRole("button", { name: "Copy Token" }));
    expect(await screen.findByRole("button", { name: "Copy failed" })).toBeInTheDocument();

    rerender(<CopyTextButton text="new-token" label="Copy Token" />);

    expect(screen.getByRole("button", { name: "Copy Token" })).toBeInTheDocument();
  });
});

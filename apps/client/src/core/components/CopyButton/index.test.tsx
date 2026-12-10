import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CopyButton } from "./index";

const setClipboard = (value: unknown) => Object.defineProperty(navigator, "clipboard", { value, configurable: true });

describe("CopyButton", () => {
  afterEach(() => setClipboard(undefined));

  it("shows the check mark after the text is on the clipboard", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard({ writeText });
    const { container } = render(<CopyButton text="snippet" label="Copy the snippet" />);

    await userEvent.click(screen.getByRole("button", { name: "Copy the snippet" }));

    expect(writeText).toHaveBeenCalledWith("snippet");
    expect(container.querySelector(".lucide-copy-check")).not.toBeNull();
  });

  it("shows no check mark when the browser refuses the write", async () => {
    setClipboard({ writeText: vi.fn().mockRejectedValue(new Error("denied")) });
    const { container } = render(<CopyButton text="snippet" label="Copy the snippet" />);

    await userEvent.click(screen.getByRole("button", { name: "Copy the snippet" }));

    expect(container.querySelector(".lucide-copy-check")).toBeNull();
  });
});

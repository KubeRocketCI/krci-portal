import { afterEach, describe, expect, it, vi } from "vitest";
import { copyToClipboard } from "./index";

const setClipboard = (value: unknown) => Object.defineProperty(navigator, "clipboard", { value, configurable: true });

describe("copyToClipboard", () => {
  afterEach(() => setClipboard(undefined));

  it("writes the text and gives true", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard({ writeText });

    await expect(copyToClipboard("text")).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith("text");
  });

  it("gives false when the browser refuses the write", async () => {
    setClipboard({ writeText: vi.fn().mockRejectedValue(new Error("denied")) });

    await expect(copyToClipboard("text")).resolves.toBe(false);
  });

  it("gives false in a page with no clipboard (http on a host that is not localhost)", async () => {
    setClipboard(undefined);

    await expect(copyToClipboard("text")).resolves.toBe(false);
  });
});

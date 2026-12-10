import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen } from "storybook/test";
import { CALLER_TOKEN, kubeconfigWith } from "@/core/components/CallerToken/__fixtures__/callerToken";
import { KubeConfigPreviewView } from "./view";

const meta = {
  title: "Core/KubeConfigPreview",
  component: KubeConfigPreviewView,
  args: { open: true, onClose: fn(), onRenew: fn(), readFailed: false },
} satisfies Meta<typeof KubeConfigPreviewView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithExpiryTime: Story = {
  args: { data: kubeconfigWith(CALLER_TOKEN, Date.now() + 8 * 60 * 60_000) },
  play: async () => {
    await expect(await screen.findByText(/The token expires in/)).toBeVisible();
    await expect(screen.getByRole("button", { name: "Copy Token" })).toBeEnabled();
  },
};

export const ExpiredToken: Story = {
  args: { data: kubeconfigWith(CALLER_TOKEN, Date.now() - 5 * 60_000) },
  play: async ({ args }) => {
    await expect(await screen.findByText(/The token expired at/)).toBeVisible();
    await expect(screen.getByRole("button", { name: "Copy Token" })).toBeDisabled();
    screen.getByRole("button", { name: "Get a new token" }).click();
    await expect(args.onRenew).toHaveBeenCalled();
  },
};

export const TokenWithNoExpiryTime: Story = {
  args: { data: kubeconfigWith(CALLER_TOKEN, null) },
  play: async () => {
    await expect(await screen.findByText("The token states no expiry time.")).toBeVisible();
  },
};

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen } from "storybook/test";
import { CALLER_TOKEN } from "@/core/components/CallerToken/__fixtures__/callerToken";
import { ConnectAssistantView } from "./view";

const API_URL = "https://portal.example.com";

const meta = {
  title: "Core/ConnectAssistant",
  component: ConnectAssistantView,
  args: { open: true, onClose: fn(), onRenew: fn(), readFailed: false },
} satisfies Meta<typeof ConnectAssistantView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithExpiryTime: Story = {
  args: { data: { apiUrl: API_URL, token: CALLER_TOKEN, tokenExpiresAt: Date.now() + 8 * 60 * 60_000 } },
  play: async () => {
    await expect(await screen.findByText(/The token expires in/)).toBeVisible();
    await expect(screen.getByRole("button", { name: "Copy Token" })).toBeEnabled();
    await expect(screen.getByRole("tabpanel")).toHaveTextContent(API_URL);
  },
};

export const ExpiredToken: Story = {
  args: { data: { apiUrl: API_URL, token: CALLER_TOKEN, tokenExpiresAt: Date.now() - 5 * 60_000 } },
  play: async ({ args }) => {
    await expect(await screen.findByText(/The token expired at/)).toBeVisible();
    await expect(screen.getByRole("button", { name: "Copy Token" })).toBeDisabled();
    screen.getByRole("button", { name: "Get a new token" }).click();
    await expect(args.onRenew).toHaveBeenCalled();
  },
};

export const TokenWithNoExpiryTime: Story = {
  args: { data: { apiUrl: API_URL, token: CALLER_TOKEN, tokenExpiresAt: null } },
  play: async () => {
    await expect(await screen.findByText("The token states no expiry time.")).toBeVisible();
  },
};

export const Loading: Story = {
  args: { data: undefined },
  play: async () => {
    await expect(await screen.findByRole("button", { name: "Copy Token" })).toBeDisabled();
    await expect(screen.queryByRole("tab")).toBeNull();
  },
};

export const ReadFailed: Story = {
  args: { data: undefined, readFailed: true },
  play: async ({ args }) => {
    await expect(await screen.findByText("The Portal could not read your token.")).toBeVisible();
    screen.getByRole("button", { name: "Try again" }).click();
    await expect(args.onRenew).toHaveBeenCalled();
  },
};

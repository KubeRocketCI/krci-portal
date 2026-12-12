import type { Meta, StoryObj } from "@storybook/react-vite";
import { OwnImageBadge } from ".";

const meta = {
  title: "Platform/Security/Own image badge",
  component: OwnImageBadge,
  parameters: { layout: "centered" },
  tags: ["autodocs"],
} satisfies Meta<typeof OwnImageBadge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OwnImage: Story = { args: { ownImage: true } };

export const ThirdPartyImage: Story = { args: { ownImage: false } };

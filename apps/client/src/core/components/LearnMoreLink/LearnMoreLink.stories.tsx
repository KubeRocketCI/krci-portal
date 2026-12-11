import type { Meta, StoryObj } from "@storybook/react-vite";
import { LearnMoreLink } from ".";

const meta = {
  title: "Core/Components/LearnMoreLink",
  component: LearnMoreLink,
  parameters: { layout: "centered" },
  tags: ["autodocs"],
} satisfies Meta<typeof LearnMoreLink>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { args: { url: "https://docs.example.test/guide" } };

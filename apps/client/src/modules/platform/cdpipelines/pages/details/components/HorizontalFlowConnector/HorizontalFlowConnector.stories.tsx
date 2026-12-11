import type { Meta, StoryObj } from "@storybook/react-vite";
import { stageTriggerType } from "@my-project/shared";
import { HorizontalFlowConnector } from ".";

const meta = {
  title: "CDPipelines/CDPipeline/Horizontal Flow Connector",
  component: HorizontalFlowConnector,
  parameters: { layout: "centered" },
  tags: ["autodocs"],
} satisfies Meta<typeof HorizontalFlowConnector>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Auto: Story = { args: { triggerType: stageTriggerType.Auto } };

export const Manual: Story = { args: { triggerType: stageTriggerType.Manual } };

export const FirstOfTheFlow: Story = { args: { triggerType: stageTriggerType.Auto, isFirst: true } };

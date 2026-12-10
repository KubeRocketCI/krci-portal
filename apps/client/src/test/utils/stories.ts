import { composeStories, setProjectAnnotations } from "@storybook/react-vite";
import { it } from "vitest";
import preview from "../../../.storybook/preview";

/** Under parallel load a story run exceeds the 5 s Vitest default. */
export const STORY_TIMEOUT_MS = 30_000;

type StoryFile = Parameters<typeof composeStories>[0];
type ComposedStories = Record<string, { run: () => Promise<void> }>;

export function itRunsEachStory(storyFile: StoryFile): void {
  setProjectAnnotations(preview);

  it.each(Object.entries(composeStories(storyFile) as ComposedStories))(
    "%s",
    async (_name, Story) => {
      await Story.run();
    },
    STORY_TIMEOUT_MS
  );
}

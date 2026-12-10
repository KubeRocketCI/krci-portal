import { describe } from "vitest";
import { itRunsEachStory } from "@/test/utils/stories";

type StoryFile = Parameters<typeof itRunsEachStory>[0];

/** Runs every story and its play function of this module in jsdom. */
const storyFiles = import.meta.glob<StoryFile>("./**/*.stories.tsx", { eager: true });

describe.each(Object.entries(storyFiles))("%s", (_path, module) => {
  itRunsEachStory(module);
});

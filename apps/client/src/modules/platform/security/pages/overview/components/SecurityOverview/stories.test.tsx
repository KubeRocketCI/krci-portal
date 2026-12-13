import { describe } from "vitest";
import { itRunsEachStory } from "@/test/utils/stories";
import * as stories from "./SecurityOverview.stories";

describe("SecurityOverview stories", () => {
  itRunsEachStory(stories);
});

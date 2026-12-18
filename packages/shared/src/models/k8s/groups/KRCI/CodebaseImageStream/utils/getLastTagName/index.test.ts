import { describe, expect, it } from "vitest";
import { CodebaseImageStream } from "../../types.js";
import { getLastTagName } from "./index.js";

const streamOf = (tags: { name: string; created: string }[] | null | undefined) =>
  ({ metadata: { name: "stream" }, spec: { codebase: "app", imageName: "registry/app", tags } }) as CodebaseImageStream;

describe("getLastTagName", () => {
  it("gives the last tag of the list, not the greatest name and not the greatest created time", () => {
    const stream = streamOf([
      { name: "1.0.0", created: "2026-12-10T12:00:00Z" },
      { name: "9.0.0", created: "2026-12-10T09:00:00Z" },
      { name: "5.0.0", created: "2026-12-10T10:00:00Z" },
    ]);

    expect(getLastTagName(stream)).toBe("5.0.0");
  });

  it.each([
    ["no stream", undefined],
    ["a stream with no tags field", streamOf(undefined)],
    ["a stream with `tags: null`", streamOf(null)],
    ["a stream with an empty list", streamOf([])],
  ])("gives undefined for %s", (_, stream) => {
    expect(getLastTagName(stream)).toBeUndefined();
  });
});

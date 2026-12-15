import { describe, expect, it } from "vitest";
import type { Pipeline, PipelineRunDraft } from "@my-project/shared";
import {
  getTriggerTemplateLabel,
  mergeDraftParams,
  mergeLabels,
  mergeParams,
  prepareStartDraft,
  withGenerateName,
} from "./helpers.js";

describe("mergeParams", () => {
  it("returns sorted defaults when no overrides", () => {
    const got = mergeParams(
      [
        { name: "b", value: "B" },
        { name: "a", value: "A" },
      ],
      {}
    );
    expect(got).toEqual([
      { name: "a", value: "A" },
      { name: "b", value: "B" },
    ]);
  });

  it("user value wins on key collision", () => {
    const got = mergeParams([{ name: "git-revision", value: "main" }], { "git-revision": "feat" });
    expect(got).toEqual([{ name: "git-revision", value: "feat" }]);
  });

  it("appends user keys absent from defaults, sorted", () => {
    const got = mergeParams([{ name: "a", value: "A" }], { z: "Z", b: "B" });
    expect(got.map((p) => p.name)).toEqual(["a", "b", "z"]);
  });

  it("handles undefined defaults and overrides", () => {
    expect(mergeParams(undefined, undefined)).toEqual([]);
    expect(mergeParams(undefined, { k: "v" })).toEqual([{ name: "k", value: "v" }]);
    expect(mergeParams([{ name: "k", value: "v" }], undefined)).toEqual([{ name: "k", value: "v" }]);
  });

  it("preserves empty-string user values (Tekton allows them)", () => {
    const got = mergeParams([{ name: "image-tag", value: "latest" }], { "image-tag": "" });
    expect(got).toEqual([{ name: "image-tag", value: "" }]);
  });
});

describe("mergeLabels", () => {
  it("user labels override draft labels", () => {
    const got = mergeLabels({ a: "1", b: "2" }, { b: "OVERRIDE", c: "3" });
    expect(got).toEqual({ a: "1", b: "OVERRIDE", c: "3" });
  });

  it("drops undefined draft label values", () => {
    const got = mergeLabels({ a: "1", b: undefined }, {});
    expect(got).toEqual({ a: "1" });
  });

  it("returns {} when both inputs are empty", () => {
    expect(mergeLabels(undefined, undefined)).toEqual({});
  });
});

describe("withGenerateName", () => {
  const draft: { metadata: Record<string, string> } = { metadata: { name: "old", namespace: "other" } };

  it("swaps name for generateName, pins the namespace and leaves the input untouched", () => {
    const got = withGenerateName(draft, "foo-run-", "edp");

    expect(got.metadata).toEqual({ generateName: "foo-run-", namespace: "edp" });
    expect(draft.metadata).toEqual({ name: "old", namespace: "other" });
  });

  it("cuts a long prefix to 58 chars so the apiserver suffix keeps the name within 63", () => {
    const prefix = `build-${"x".repeat(70)}-`;
    const got = withGenerateName(draft, prefix, "edp");

    expect(got.metadata.generateName).toBe(`build-${"x".repeat(51)}-`);
    expect(got.metadata.generateName).toHaveLength(58);
  });

  it("cuts a long prefix without a trailing dash at 58 chars", () => {
    expect(withGenerateName(draft, "y".repeat(70), "edp").metadata.generateName).toBe("y".repeat(58));
  });
});

describe("mergeDraftParams", () => {
  it("merges user params over the draft params in place and returns the draft", () => {
    const draft = {
      spec: {
        params: [
          { name: "b", value: "1" },
          { name: "a", value: "0" },
        ],
      },
    };

    const got = mergeDraftParams(draft, { b: "2", c: "3" });

    expect(got).toBe(draft);
    expect(draft.spec.params).toEqual([
      { name: "a", value: "0" },
      { name: "b", value: "2" },
      { name: "c", value: "3" },
    ]);
  });

  it("creates spec.params when the draft has none", () => {
    expect(mergeDraftParams({}, { a: "1" })).toEqual({ spec: { params: [{ name: "a", value: "1" }] } });
  });
});

describe("prepareStartDraft", () => {
  const baseDraft = {
    apiVersion: "tekton.dev/v1",
    kind: "PipelineRun",
    metadata: { name: "old-name", namespace: "edp", labels: { a: "1" } },
    spec: {
      pipelineRef: { name: "foo-build" },
      params: [{ name: "git-revision", value: "main" }],
    },
  } as unknown as PipelineRunDraft;

  it("replaces metadata.name with metadata.generateName and pins namespace", () => {
    const got = prepareStartDraft(baseDraft, "foo-build", "edp", undefined, undefined) as Record<string, unknown>;
    const meta = got.metadata as Record<string, unknown>;

    expect(meta.name).toBeUndefined();
    expect(meta.generateName).toBe("foo-build-run-");
    expect(meta.namespace).toBe("edp");
  });

  it("does not mutate the input draft", () => {
    prepareStartDraft(baseDraft, "foo-build", "edp", { "git-revision": "feat" }, { extra: "x" });
    expect((baseDraft.metadata as Record<string, unknown>).name).toBe("old-name");
    expect((baseDraft.metadata as Record<string, unknown>).labels).toEqual({ a: "1" });
    expect((baseDraft.spec as { params: unknown }).params).toEqual([{ name: "git-revision", value: "main" }]);
  });

  it("merges user params over Pipeline defaults (user wins)", () => {
    const got = prepareStartDraft(
      baseDraft,
      "foo-build",
      "edp",
      { "git-revision": "feat-branch" },
      undefined
    ) as Record<string, unknown>;

    const params = (got.spec as { params: Array<{ name: string; value: unknown }> }).params;
    expect(params.find((p) => p.name === "git-revision")?.value).toBe("feat-branch");
  });

  it("merges user labels over draft labels (user wins)", () => {
    const got = prepareStartDraft(baseDraft, "foo-build", "edp", undefined, {
      a: "OVERRIDE",
      extra: "x",
    }) as Record<string, unknown>;

    const labels = (got.metadata as { labels: Record<string, string> }).labels;
    expect(labels.a).toBe("OVERRIDE");
    expect(labels.extra).toBe("x");
  });

  it("pins namespace to the requested namespace", () => {
    const got = prepareStartDraft(baseDraft, "foo-build", "other-ns", undefined, undefined) as Record<string, unknown>;
    expect((got.metadata as Record<string, unknown>).namespace).toBe("other-ns");
  });
});

describe("getTriggerTemplateLabel", () => {
  it("returns label value when present", () => {
    const pipe = {
      metadata: {
        name: "x",
        namespace: "edp",
        labels: { "app.edp.epam.com/triggertemplate": "foo-tt" },
      },
    } as unknown as Pipeline;
    expect(getTriggerTemplateLabel(pipe)).toBe("foo-tt");
  });

  it("returns undefined when absent", () => {
    const pipe = { metadata: { name: "x", namespace: "edp", labels: {} } } as unknown as Pipeline;
    expect(getTriggerTemplateLabel(pipe)).toBeUndefined();
  });

  it("returns undefined when label is empty string", () => {
    const pipe = {
      metadata: { name: "x", namespace: "edp", labels: { "app.edp.epam.com/triggertemplate": "" } },
    } as unknown as Pipeline;
    expect(getTriggerTemplateLabel(pipe)).toBeUndefined();
  });
});

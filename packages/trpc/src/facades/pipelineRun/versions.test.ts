import { describe, expect, it } from "vitest";
import type { PipelineRun } from "@my-project/shared";
import { autoDeployOf, versionsOf } from "./versions.js";

function run(labels: Record<string, string> | undefined, params?: { name: string; value: unknown }[]): PipelineRun {
  return {
    apiVersion: "tekton.dev/v1",
    kind: "PipelineRun",
    metadata: { name: "deploy-demo-dev-k3j9s", namespace: "edp", ...(labels ? { labels } : {}) },
    spec: params ? { params } : {},
  } as PipelineRun;
}

const DEPLOY = { "app.edp.epam.com/pipelinetype": "deploy" };

function deployRun(payload: unknown) {
  return run(DEPLOY, [{ name: "APPLICATIONS_PAYLOAD", value: payload }]);
}

describe("autoDeployOf", () => {
  it.each([
    ["the label", { "app.edp.epam.com/cdstagedeploy": "demo-dev-x1" }, true],
    ["no label", { "app.edp.epam.com/pipelinetype": "deploy" }, false],
    ["no labels", undefined, false],
    ["an empty label value", { "app.edp.epam.com/cdstagedeploy": "" }, false],
  ])("is decided by %s", (_, labels, expected) => {
    expect(autoDeployOf(run(labels))).toBe(expected);
  });
});

describe("versionsOf", () => {
  it("gives the entries of the payload sorted by Project, with customValues as given", () => {
    const payload = JSON.stringify({
      "zeta-app": { imageTag: "2.0.0", customValues: true },
      "alpha-app": { imageTag: "1.4.2", customValues: false, imageDigest: "sha256:0123" },
    });

    expect(versionsOf(deployRun(payload))).toEqual([
      { project: "alpha-app", version: "1.4.2", customValues: false },
      { project: "zeta-app", version: "2.0.0", customValues: true },
    ]);
  });

  it("gives customValues null for an entry without it, and for a JSON null", () => {
    const payload = JSON.stringify({ a: { imageTag: "1" }, b: { imageTag: "2", customValues: null } });

    expect(versionsOf(deployRun(payload))).toEqual([
      { project: "a", version: "1", customValues: null },
      { project: "b", version: "2", customValues: null },
    ]);
  });

  it("gives customValues null when it is not a boolean, and keeps the other entries", () => {
    const payload = JSON.stringify({
      a: { imageTag: "1", customValues: "yes" },
      b: { imageTag: "2", customValues: 1 },
    });

    expect(versionsOf(deployRun(payload))).toEqual([
      { project: "a", version: "1", customValues: null },
      { project: "b", version: "2", customValues: null },
    ]);
  });

  it("sorts by code unit, not by the insertion order of the payload or the locale", () => {
    const payload =
      '{"b":{"imageTag":"1"},"10":{"imageTag":"1"},"app.1":{"imageTag":"1"},"app-1":{"imageTag":"1"},"B":{"imageTag":"1"},"2":{"imageTag":"1"}}';

    expect(versionsOf(deployRun(payload))?.map((entry) => entry.project)).toEqual([
      "10",
      "2",
      "B",
      "app-1",
      "app.1",
      "b",
    ]);
  });

  it("keeps a Project named __proto__ as a Project", () => {
    expect(versionsOf(deployRun('{"__proto__":{"imageTag":"1"},"a":{"imageTag":"2"}}'))).toEqual([
      { project: "__proto__", version: "1", customValues: null },
      { project: "a", version: "2", customValues: null },
    ]);
  });

  it("gives the tag as it is, also an empty one", () => {
    expect(versionsOf(deployRun('{"a":{"imageTag":""},"b":{"imageTag":"NaN"}}'))).toEqual([
      { project: "a", version: "", customValues: null },
      { project: "b", version: "NaN", customValues: null },
    ]);
  });

  it("gives an empty list for an empty payload object", () => {
    expect(versionsOf(deployRun("{}"))).toEqual([]);
  });

  it("takes the first param of the name", () => {
    const first = '{"a":{"imageTag":"1"}}';
    const second = '{"b":{"imageTag":"2"}}';
    const twice = run(DEPLOY, [
      { name: "APPLICATIONS_PAYLOAD", value: first },
      { name: "APPLICATIONS_PAYLOAD", value: second },
    ]);

    expect(versionsOf(twice)).toEqual([{ project: "a", version: "1", customValues: null }]);
  });

  it.each([
    ["no params", run(DEPLOY)],
    ["no APPLICATIONS_PAYLOAD param", run(DEPLOY, [{ name: "CDPIPELINE", value: "demo" }])],
    ["an empty value", deployRun("")],
    ["a value that is not text", deployRun(["a"])],
    ["text that is not JSON", deployRun("{not json")],
    ["a JSON array", deployRun('[{"imageTag":"1"}]')],
    ["a JSON string", deployRun('"a"')],
    ["a JSON number", deployRun("7")],
    ["JSON null", deployRun("null")],
    ["an entry that is a string", deployRun('{"a":"1.0.0"}')],
    ["an entry that is null", deployRun('{"a":null}')],
    ["an entry that is an array", deployRun('{"a":[{"imageTag":"1"}]}')],
    ["an entry without imageTag", deployRun('{"a":{"customValues":true}}')],
    ["an imageTag that is not text", deployRun('{"a":{"imageTag":1}}')],
    ["one bad entry beside a good one", deployRun('{"a":{"imageTag":"1"},"b":{}}')],
  ])("gives null for %s", (_, input) => {
    expect(versionsOf(input)).toBeNull();
  });

  it.each([
    ["a Build run", { "app.edp.epam.com/pipelinetype": "build" }],
    ["a Clean run", { "app.edp.epam.com/pipelinetype": "clean" }],
    ["a run with no type", {}],
    ["a run with no labels", undefined],
  ])("gives null for %s, also with a valid payload", (_, labels) => {
    const input = run(labels, [{ name: "APPLICATIONS_PAYLOAD", value: '{"a":{"imageTag":"1"}}' }]);

    expect(versionsOf(input)).toBeNull();
  });
});

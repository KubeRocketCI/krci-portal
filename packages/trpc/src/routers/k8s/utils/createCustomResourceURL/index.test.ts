import { describe, expect, test } from "vitest";
import { createCustomResourceURL } from "./index.js";
import type { K8sResourceConfig } from "@my-project/shared";

describe("createCustomResourceURL", () => {
  test("creates URL for core namespaced resource", () => {
    const resourceConfig: K8sResourceConfig = {
      apiVersion: "v1",
      group: "",
      version: "v1",
      kind: "Pod",
      singularName: "pod",
      pluralName: "pods",
    };

    const result = createCustomResourceURL({
      resourceConfig,
      namespace: "default",
    });

    expect(result).toBe("/api/v1/namespaces/default/pods");
  });

  test("creates URL for core cluster-scoped resource", () => {
    const resourceConfig: K8sResourceConfig = {
      apiVersion: "v1",
      group: "",
      version: "v1",
      kind: "Node",
      singularName: "node",
      pluralName: "nodes",
    };

    const result = createCustomResourceURL({
      resourceConfig,
      namespace: "default",
    });

    expect(result).toBe("/api/v1/nodes");
  });

  test("creates URL for custom resource with group", () => {
    const resourceConfig: K8sResourceConfig = {
      apiVersion: "apps/v1",
      group: "apps",
      version: "v1",
      kind: "Deployment",
      singularName: "deployment",
      pluralName: "deployments",
    };

    const result = createCustomResourceURL({
      resourceConfig,
      namespace: "production",
    });

    expect(result).toBe("/apis/apps/v1/namespaces/production/deployments");
  });

  test("creates URL with resource name", () => {
    const resourceConfig: K8sResourceConfig = {
      apiVersion: "v1",
      group: "",
      version: "v1",
      kind: "Pod",
      singularName: "pod",
      pluralName: "pods",
    };

    const result = createCustomResourceURL({
      resourceConfig,
      namespace: "default",
      name: "my-pod",
    });

    expect(result).toBe("/api/v1/namespaces/default/pods/my-pod");
  });

  test("creates URL with label selector", () => {
    const resourceConfig: K8sResourceConfig = {
      apiVersion: "v1",
      group: "",
      version: "v1",
      kind: "Pod",
      singularName: "pod",
      pluralName: "pods",
    };

    const result = createCustomResourceURL({
      resourceConfig,
      namespace: "default",
      labels: { app: "my-app", env: "prod" },
    });

    expect(result).toContain("/api/v1/namespaces/default/pods?labelSelector=");
    // Label selector values are URL encoded
    expect(decodeURIComponent(result)).toContain("app=my-app,env=prod");
  });

  test("creates URL with name and label selector", () => {
    const resourceConfig: K8sResourceConfig = {
      apiVersion: "apps/v1",
      group: "apps",
      version: "v1",
      kind: "Deployment",
      singularName: "deployment",
      pluralName: "deployments",
    };

    const result = createCustomResourceURL({
      resourceConfig,
      namespace: "default",
      name: "my-deployment",
      labels: { app: "my-app" },
    });

    expect(result).toContain("/apis/apps/v1/namespaces/default/deployments/my-deployment?labelSelector=");
  });

  test("handles empty group for custom resource", () => {
    const resourceConfig: K8sResourceConfig = {
      apiVersion: "v1",
      group: "",
      version: "v1",
      kind: "CustomResource",
      singularName: "customresource",
      pluralName: "customresources",
    };

    const result = createCustomResourceURL({
      resourceConfig,
      namespace: "default",
    });

    // Empty group means core API, which uses /api not /apis
    expect(result).toBe("/api/v1/namespaces/default/customresources");
  });

  test("uses apiVersion when version is not provided", () => {
    const resourceConfig: K8sResourceConfig = {
      apiVersion: "apps/v1",
      group: "apps",
      version: "v1",
      kind: "Deployment",
      singularName: "deployment",
      pluralName: "deployments",
    };

    const result = createCustomResourceURL({
      resourceConfig,
      namespace: "default",
    });

    expect(result).toBe("/apis/apps/v1/namespaces/default/deployments");
  });

  test("handles Namespace kind correctly", () => {
    const resourceConfig: K8sResourceConfig = {
      apiVersion: "v1",
      group: "",
      version: "v1",
      kind: "Namespace",
      singularName: "namespace",
      pluralName: "namespaces",
    };

    const result = createCustomResourceURL({
      resourceConfig,
      namespace: "default",
    });

    expect(result).toBe("/api/v1/namespaces");
  });

  test("handles PersistentVolume (cluster-scoped)", () => {
    const resourceConfig: K8sResourceConfig = {
      apiVersion: "v1",
      group: "",
      version: "v1",
      kind: "PersistentVolume",
      singularName: "persistentvolume",
      pluralName: "persistentvolumes",
    };

    const result = createCustomResourceURL({
      resourceConfig,
      namespace: "default",
    });

    expect(result).toBe("/api/v1/persistentvolumes");
  });

  test("ignores the namespace for a cluster-scoped custom resource with a group", () => {
    const resourceConfig: K8sResourceConfig = {
      apiVersion: "example.io/v1",
      group: "example.io",
      version: "v1",
      kind: "Widget",
      singularName: "widget",
      pluralName: "widgets",
      clusterScoped: true,
    };

    const result = createCustomResourceURL({
      resourceConfig,
      namespace: "default",
      name: "my-widget",
    });

    expect(result).toBe("/apis/example.io/v1/widgets/my-widget");
  });

  describe("path segments", () => {
    const resourceConfig: K8sResourceConfig = {
      apiVersion: "apps/v1",
      group: "apps",
      version: "v1",
      kind: "Deployment",
      singularName: "deployment",
      pluralName: "deployments",
    };

    test("appends a subresource after the name", () => {
      expect(createCustomResourceURL({ resourceConfig, namespace: "ns", name: "web", subresource: "scale" })).toBe(
        "/apis/apps/v1/namespaces/ns/deployments/web/scale"
      );
    });

    test("encodes a query character in a name", () => {
      expect(createCustomResourceURL({ resourceConfig, namespace: "ns", name: "web?watch=1" })).toBe(
        "/apis/apps/v1/namespaces/ns/deployments/web%3Fwatch%3D1"
      );
    });

    test.each([
      ["a parent reference", { namespace: "../kube-system" }],
      ["two dots", { namespace: ".." }],
      ["a dot", { name: "." }],
      ["a slash", { name: "a/b" }],
      ["a percent sign", { name: "%2e%2e" }],
      ["an unpaired surrogate", { name: "a\uD800" }],
      ["a non-string value", { namespace: [".."] as unknown as string }],
      ["a parent reference in the subresource", { name: "web", subresource: ".." }],
    ])("refuses %s with a 400", (_, segments) => {
      expect(() => createCustomResourceURL({ resourceConfig, namespace: "ns", ...segments })).toThrow(
        expect.objectContaining({
          name: "K8sApiError",
          statusCode: 400,
          message: "Kubernetes API request refused: a segment of the request path is not valid",
        })
      );
    });

    test.each([
      ["a parent reference group", { group: ".." }],
      ["a group with a slash", { group: "apps/v1/namespaces/kube-system" }],
      ["a parent reference version", { version: ".." }],
      ["a parent reference resource type", { pluralName: "../../../api/v1/secrets" }],
      ["an empty resource type", { pluralName: "" }],
    ])("refuses %s of the resource config with a 400", (_, fields) => {
      expect(() =>
        createCustomResourceURL({ resourceConfig: { ...resourceConfig, ...fields }, namespace: "ns", name: "web" })
      ).toThrow(expect.objectContaining({ name: "K8sApiError", statusCode: 400 }));
    });

    test("encodes a query character in a resource type", () => {
      expect(
        createCustomResourceURL({
          resourceConfig: { ...resourceConfig, pluralName: "deployments?watch=1" },
          namespace: "ns",
        })
      ).toBe("/apis/apps/v1/namespaces/ns/deployments%3Fwatch%3D1");
    });

    test("refuses a parent reference version of a core resource", () => {
      expect(() =>
        createCustomResourceURL({
          resourceConfig: {
            apiVersion: "v1",
            group: "",
            version: "..",
            kind: "Pod",
            singularName: "pod",
            pluralName: "pods",
          },
          namespace: "ns",
        })
      ).toThrow(expect.objectContaining({ statusCode: 400 }));
    });
  });
});

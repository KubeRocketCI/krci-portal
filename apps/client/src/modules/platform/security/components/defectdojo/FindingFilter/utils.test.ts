import { FINDING_SEARCH_MAX_LENGTH } from "@my-project/shared";
import { describe, expect, it } from "vitest";
import type { SelectOption } from "@/core/components/form";
import {
  OVERVIEW_CONTROLS,
  OVERVIEW_FILTER_DEFAULTS,
  SECRET_FILTER_DEFAULTS,
  VULNERABILITY_FILTER_DEFAULTS,
} from "./constants";
import { ALL } from "./types";
import {
  VALUE_RULES,
  normalizeFindingValues,
  placeOfValue,
  placeSelection,
  requestPlace,
  requestSeverity,
  searchText,
  type ScopeData,
} from "./utils";

/** The options that are places: a separator is none. */
const places = (options: SelectOption[]) => options.filter((option) => option.kind !== "separator");

const place = (cluster: string, namespace: string, environment: { cdPipeline: string; stage: string } | null) => ({
  cluster,
  namespace,
  environment,
});

function scopeOf(namespaces: ScopeData["namespaces"]): ScopeData {
  const clusters = [...new Set(namespaces.map((entry) => entry.cluster))];
  return { state: "data", defaultClusters: clusters, stageClusters: clusters, clusters, namespaces };
}

const TWO_CLUSTERS = scopeOf([
  place("remote-cluster", "monitoring", null),
  place("in-cluster", "krci-demo-qa", { cdPipeline: "demo", stage: "qa" }),
  place("in-cluster", "argocd", null),
  place("remote-cluster", "krci-demo-prod", { cdPipeline: "demo", stage: "prod" }),
  place("in-cluster", "krci-demo-dev", { cdPipeline: "demo", stage: "dev" }),
]);

const ONE_CLUSTER = scopeOf([
  place("in-cluster", "krci-demo-dev", { cdPipeline: "demo", stage: "dev" }),
  place("in-cluster", "argocd", null),
]);

describe("normalizeFindingValues: the value rules on the values of a URL or of a form", () => {
  const values = (patch: Partial<typeof VULNERABILITY_FILTER_DEFAULTS>) => ({
    ...VULNERABILITY_FILTER_DEFAULTS,
    ...patch,
  });

  it("clears the Project and turns Mitigated into Active at the Runtime level, which has neither", () => {
    expect(normalizeFindingValues(values({ level: "runtime", codebase: "demo-app", state: "mitigated" }))).toEqual({
      codebase: "",
      state: "active",
    });
  });

  it("keeps the other states at the Runtime level", () => {
    expect(normalizeFindingValues(values({ state: "riskAccepted" }))).toEqual({});
  });

  it.each(["code", "image"] as const)("clears the Namespace and the cluster at the %s level", (level) => {
    expect(
      normalizeFindingValues(
        values({ level, namespace: "krci-demo-dev", cluster: ["in-cluster"], codebase: "demo-app", state: "mitigated" })
      )
    ).toEqual({ namespace: "", cluster: [] });
  });

  it("keeps the scan of the Image level, which the tiles of two scans write", () => {
    expect(normalizeFindingValues(values({ level: "image", scanner: "Anchore Grype" }))).toEqual({});
  });

  it.each(["code", "runtime"] as const)(
    "clears the scan at the %s level, which has no pair of scans to narrow",
    (level) => {
      expect(normalizeFindingValues(values({ level, scanner: "Trivy Scan" }))).toEqual({ scanner: "" });
    }
  );

  it("clears the scan when the Level changes away from Image: a click and a link reach the same state", () => {
    const atImage = values({ level: "image", scanner: "Trivy Scan", severity: "High" });

    expect(normalizeFindingValues({ ...atImage, level: "code" })).toEqual({ scanner: "" });
    expect(normalizeFindingValues(atImage)).toEqual({});
  });

  it("drops a cluster that no namespace goes with: nothing would show it and Clear would show for nothing", () => {
    expect(normalizeFindingValues(values({ cluster: ["in-cluster"] }))).toEqual({ cluster: [] });
    expect(normalizeFindingValues(values({ namespace: "krci-demo-dev", cluster: ["in-cluster"] }))).toEqual({});
  });

  it("empties a Search of spaces, which filters nothing, and keeps one that ends in a space", () => {
    expect(normalizeFindingValues(values({ search: " " }))).toEqual({ search: "" });
    expect(normalizeFindingValues(values({ search: "   " }))).toEqual({ search: "" });
    expect(normalizeFindingValues(values({ search: "libc " }))).toEqual({});
    expect(normalizeFindingValues(values({ search: "" }))).toEqual({});
  });

  it("joins a value with no control of its own to the rules by one more entry, whatever the value", () => {
    const rules: Parameters<typeof normalizeFindingValues>[1] = [
      ...VALUE_RULES,
      { name: "extra", reset: "", inert: (view) => !view.place },
    ];
    const withExtra = (patch: Partial<typeof VULNERABILITY_FILTER_DEFAULTS>, extra = "x") => ({
      ...values(patch),
      extra,
    });

    expect(normalizeFindingValues(withExtra({ level: "image" }), rules)).toEqual({ extra: "" });
    expect(normalizeFindingValues(withExtra({ level: "runtime" }), rules)).toEqual({});
    expect(normalizeFindingValues(withExtra({ level: "image" }, ""), rules)).toEqual({});
    expect(normalizeFindingValues(withExtra({ level: "image" }))).toEqual({});
  });
});

describe("normalizeFindingValues without a Level: Exposed Secrets has none, so both lists stay in view", () => {
  const values = (patch: Partial<typeof SECRET_FILTER_DEFAULTS>) => ({ ...SECRET_FILTER_DEFAULTS, ...patch });

  it("keeps the Namespace, the Project and Mitigated", () => {
    expect(
      normalizeFindingValues(
        values({ namespace: "krci-demo-dev", cluster: ["in-cluster"], codebase: "demo-app", state: "mitigated" })
      )
    ).toEqual({});
  });

  it("drops a cluster that no namespace goes with", () => {
    expect(normalizeFindingValues(values({ cluster: ["in-cluster"] }))).toEqual({ cluster: [] });
  });

  it("has no Search to empty: the form holds no `search`", () => {
    expect(normalizeFindingValues(values({}))).toEqual({});
  });
});

describe("normalizeFindingValues on the Findings Overview: Level All keeps every scope in view", () => {
  const values = (patch: Partial<typeof OVERVIEW_FILTER_DEFAULTS>) => ({ ...OVERVIEW_FILTER_DEFAULTS, ...patch });
  const picked: Partial<typeof OVERVIEW_FILTER_DEFAULTS> = {
    namespace: "krci-demo-dev",
    cluster: ["in-cluster"],
    codebase: "demo-app",
    state: "mitigated",
  };

  it("keeps the Namespace, the Project and Mitigated at All", () => {
    expect(normalizeFindingValues(values(picked))).toEqual({});
  });

  it("clears the Namespace at Code, and the Project and Mitigated at Runtime", () => {
    expect(normalizeFindingValues(values({ ...picked, level: "code" }))).toEqual({ namespace: "", cluster: [] });
    expect(normalizeFindingValues(values({ ...picked, level: "runtime" }))).toEqual({ codebase: "", state: "active" });
  });
});

describe("OVERVIEW_CONTROLS: the bar of the Findings Overview by the Level in view", () => {
  const names = (level: keyof typeof OVERVIEW_CONTROLS) => OVERVIEW_CONTROLS[level].map((control) => control.name);

  it("shows the Namespace while Runtime is in view and the Project while Code or Image is", () => {
    expect(names(ALL)).toEqual(["level", "namespace", "codebase", "severity", "state"]);
    expect(names("runtime")).toEqual(["level", "namespace", "severity", "state"]);
    expect(names("code")).toEqual(["level", "codebase", "severity", "state"]);
    expect(names("image")).toEqual(["level", "codebase", "severity", "state"]);
  });

  it("fits one row of 12 columns at All with Clear, and has All among the Levels", () => {
    const clear = 1;
    expect(OVERVIEW_CONTROLS[ALL].reduce((sum, control) => sum + control.spans, clear)).toBeLessThanOrEqual(12);
    expect(OVERVIEW_CONTROLS[ALL][0]).toMatchObject({ name: "level", allOption: true });
  });

  it("says on the Severity that it narrows the tabs only", () => {
    expect(OVERVIEW_CONTROLS[ALL].find((control) => control.name === "severity")?.tooltip).toBe(
      "Narrows the Namespaces and Projects tabs."
    );
  });
});

describe("placeSelection: the options of the Namespace control and the one that is picked", () => {
  const none = { namespace: "", cluster: [] as string[] };

  it("names a place by its namespace and Environment, and by its cluster when the scope has more than one", () => {
    expect(places(placeSelection(ONE_CLUSTER, none).options).map((option) => option.label)).toEqual([
      "krci-demo-dev (demo / dev)",
      "argocd",
    ]);
    expect(places(placeSelection(TWO_CLUSTERS, none).options).map((option) => option.label)).toEqual([
      "in-cluster / krci-demo-dev (demo / dev)",
      "in-cluster / krci-demo-qa (demo / qa)",
      "remote-cluster / krci-demo-prod (demo / prod)",
      "in-cluster / argocd",
      "remote-cluster / monitoring",
    ]);
  });

  it("lists the places with an Environment first, a separator, then the others", () => {
    const options = placeSelection(TWO_CLUSTERS, none).options;

    expect(options.map((option) => option.kind ?? "item")).toEqual([
      "item",
      "item",
      "item",
      "separator",
      "item",
      "item",
    ]);
  });

  it("has no separator when one of the two groups is empty", () => {
    const onlyOthers = scopeOf([place("in-cluster", "argocd", null)]);

    expect(placeSelection(onlyOthers, none).options.map((option) => option.kind ?? "item")).toEqual(["item"]);
  });

  it("gives every place its own value, which is not its namespace", () => {
    const values = places(placeSelection(TWO_CLUSTERS, none).options).map((option) => option.value);

    expect(new Set(values).size).toBe(values.length);
    expect(values).not.toContain("argocd");
  });

  it("can be searched by namespace, cluster and Environment: the value is no text of the label", () => {
    const dev = placeSelection(TWO_CLUSTERS, none).options[0];

    expect(dev.keywords).toEqual(
      expect.arrayContaining(["krci-demo-dev", "in-cluster", "demo / dev", "in-cluster / krci-demo-dev (demo / dev)"])
    );
  });

  it("picks nothing without a namespace", () => {
    expect(placeSelection(TWO_CLUSTERS, none).value).toBe("");
  });

  it("picks the place of a namespace and its cluster, as a drill-down link carries them", () => {
    const { options, value } = placeSelection(TWO_CLUSTERS, {
      namespace: "krci-demo-prod",
      cluster: ["remote-cluster"],
    });

    expect(options.find((option) => option.value === value)?.label).toBe(
      "remote-cluster / krci-demo-prod (demo / prod)"
    );
  });

  it("picks the place of a namespace that only one cluster of the scope has, with no cluster given", () => {
    const { options, value } = placeSelection(TWO_CLUSTERS, { namespace: "monitoring", cluster: [] });

    expect(options.find((option) => option.value === value)?.label).toBe("remote-cluster / monitoring");
  });

  it("shows the namespace as it was given when no single place matches it", () => {
    const sameNamespaceTwice = scopeOf([place("in-cluster", "shared", null), place("remote-cluster", "shared", null)]);

    for (const [scope, applied] of [
      [sameNamespaceTwice, { namespace: "shared", cluster: [] as string[] }],
      [sameNamespaceTwice, { namespace: "shared", cluster: ["in-cluster", "remote-cluster"] }],
      [TWO_CLUSTERS, { namespace: "gone", cluster: ["in-cluster"] }],
      [null, { namespace: "krci-demo-dev", cluster: [] as string[] }],
    ] as const) {
      const { options, value } = placeSelection(scope, applied);

      expect(options.find((option) => option.value === value)?.label).toBe(applied.namespace);
    }
  });
});

describe("placeOfValue: what picking an option writes", () => {
  it("writes the namespace and the cluster of the place, and nothing for the empty text of a cleared control", () => {
    const { options } = placeSelection(TWO_CLUSTERS, { namespace: "", cluster: [] });

    expect(placeOfValue(TWO_CLUSTERS, options[2].value)).toEqual({
      namespace: "krci-demo-prod",
      cluster: ["remote-cluster"],
    });
    expect(placeOfValue(TWO_CLUSTERS, "")).toEqual({ namespace: "", cluster: [] });
    expect(placeOfValue(null, options[0].value)).toEqual({ namespace: "", cluster: [] });
  });
});

describe("searchText: the text a list request searches for", () => {
  it("trims the text", () => {
    expect(searchText("  CVE-2026-0001 ")).toBe("CVE-2026-0001");
  });

  it("is nothing for an empty text, a text of spaces and a text over the longest length", () => {
    expect(searchText("")).toBeUndefined();
    expect(searchText("   ")).toBeUndefined();
    expect(searchText("a".repeat(FINDING_SEARCH_MAX_LENGTH + 1))).toBeUndefined();
    expect(searchText("a".repeat(FINDING_SEARCH_MAX_LENGTH))).toBe("a".repeat(FINDING_SEARCH_MAX_LENGTH));
  });
});

describe("requestSeverity: the severity of a list request", () => {
  it("is none for every severity, and the severity otherwise", () => {
    expect(requestSeverity({ severity: ALL })).toBeUndefined();
    expect(requestSeverity({ severity: "High" })).toBe("High");
  });
});

describe("requestPlace: the place of a Runtime list request", () => {
  it("names the clusters and the namespace that are set, and nothing for what is empty", () => {
    expect(requestPlace({ namespace: "krci-demo-dev", cluster: ["in-cluster"] })).toEqual({
      clusters: ["in-cluster"],
      workloadNamespace: "krci-demo-dev",
    });
    expect(requestPlace({ namespace: "", cluster: [] })).toEqual({
      clusters: undefined,
      workloadNamespace: undefined,
    });
  });
});

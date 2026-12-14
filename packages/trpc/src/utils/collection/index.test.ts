import { describe, expect, it } from "vitest";
import { z } from "@my-project/shared";
import { collectionComparator, collectionPager, type CollectionOrder } from "./index.js";

interface Resource {
  metadata: { name: string };
}

interface Environment extends Resource {
  order: number;
  name: string;
}

const environment = (order: number, name: string): Environment => ({ metadata: { name: `shop-${name}` }, order, name });

const ENVIRONMENTS: CollectionOrder<Environment, [number, string]> = {
  collection: "environments",
  sortKey: { schema: z.tuple([z.number(), z.string()]), of: ({ order, name }) => [order, name] },
};

interface Branch extends Resource {
  branchName: string;
}

const branch = (branchName: string, resourceName: string): Branch => ({ metadata: { name: resourceName }, branchName });

const BRANCHES: CollectionOrder<Branch, [string]> = {
  collection: "branches",
  sortKey: { schema: z.tuple([z.string()]), of: ({ branchName }) => [branchName] },
};

const PROJECTS: CollectionOrder<Resource> = { collection: "projects" };

const SCOPE = { namespace: "edp" };

function pagesOf<Row extends Resource, Key extends readonly (string | number)[]>(
  rows: Row[],
  order: CollectionOrder<Row, Key>,
  limit: number
): string[][] {
  const pages: string[][] = [];
  let cursor: string | undefined;
  do {
    const page = collectionPager(order, { limit, cursor }, SCOPE).pageOf(rows);
    pages.push(page.rows.map((row) => row.metadata.name));
    cursor = page.nextCursor ?? undefined;
  } while (cursor !== undefined && pages.length < 20);
  return pages;
}

describe("collectionPager", () => {
  it("sorts by the resource name, by code units, with no sort key", () => {
    const rows = ["app1", "app.1", "app", "App", "app-1"].map((name) => ({ metadata: { name } }));

    expect(pagesOf(rows, PROJECTS, 2)).toEqual([["App", "app"], ["app-1", "app.1"], ["app1"]]);
  });

  it("sorts by each part of the sort key: a number by its value, a string by its code units", () => {
    const rows = [
      environment(10, "prod"),
      environment(2, "qa"),
      environment(2, "QA"),
      environment(0, "dev"),
      environment(2, "perf"),
    ];

    expect(pagesOf(rows, ENVIRONMENTS, 10)).toEqual([["shop-dev", "shop-QA", "shop-perf", "shop-qa", "shop-prod"]]);
  });

  it("gives each row of a group with an equal sort key one time, in name order, when the group crosses a page", () => {
    const rows = [
      branch("main", "app-main-x7k2q"),
      branch("main", "app-main"),
      branch("main", "app-main-b4d9z"),
      branch("develop", "app-develop"),
    ];

    expect(pagesOf(rows, BRANCHES, 2)).toEqual([
      ["app-develop", "app-main"],
      ["app-main-b4d9z", "app-main-x7k2q"],
    ]);
  });

  it("does not change the order of the rows that the caller gave", () => {
    const rows = [environment(1, "qa"), environment(0, "dev")];

    collectionPager(ENVIRONMENTS, { limit: 1 }, SCOPE).pageOf(rows);

    expect(rows.map((row) => row.name)).toEqual(["qa", "dev"]);
  });

  it("refuses the cursor of another collection with the same scope, and of a list with another sort key", () => {
    const rows = [environment(0, "dev"), environment(1, "qa")];
    const { nextCursor } = collectionPager(ENVIRONMENTS, { limit: 1 }, SCOPE).pageOf(rows);
    const cursor = nextCursor as string;
    const environmentsByName: CollectionOrder<Environment, [string]> = {
      collection: "environments",
      sortKey: { schema: z.tuple([z.string()]), of: ({ name }) => [name] },
    };

    const invalidInput = expect.objectContaining({ code: "BAD_REQUEST" });

    expect(() => collectionPager(PROJECTS, { limit: 1, cursor }, SCOPE)).toThrow(invalidInput);
    expect(() => collectionPager(environmentsByName, { limit: 1, cursor }, SCOPE)).toThrow(invalidInput);
    expect(collectionPager(ENVIRONMENTS, { limit: 1, cursor }, SCOPE).pageOf(rows).rows).toEqual([rows[1]]);
  });
});

describe("collectionComparator", () => {
  it("sorts the rows in the order of the pages of the collection", () => {
    const rows = [
      environment(10, "prod"),
      environment(2, "qa"),
      { ...environment(2, "QA"), metadata: { name: "shop-QA-2" } },
      environment(-1, "sandbox"),
      environment(2, "perf"),
      environment(2, "QA"),
      environment(0, "dev"),
    ];

    const sorted = [...rows].sort(collectionComparator(ENVIRONMENTS)).map((row) => row.metadata.name);

    expect(sorted).toEqual(["shop-sandbox", "shop-dev", "shop-QA", "shop-QA-2", "shop-perf", "shop-qa", "shop-prod"]);
    expect([sorted]).toEqual(pagesOf(rows, ENVIRONMENTS, 10));
  });
});

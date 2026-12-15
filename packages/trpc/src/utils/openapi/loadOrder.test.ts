import "@my-project/shared";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildOpenApiDocument } from "./index.js";

const readApiFile = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../../api/${name}`, import.meta.url), "utf8"));

describe("buildOpenApiDocument after the shared package loads first", () => {
  it("equals the committed document", () => {
    const document = JSON.parse(JSON.stringify(buildOpenApiDocument()));

    expect(document).toEqual(readApiFile("openapi.json"));
  });
});

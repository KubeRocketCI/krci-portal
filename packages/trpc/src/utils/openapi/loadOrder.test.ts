import "@my-project/shared";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildOpenApiDocument, ROUTES_WITHOUT_PROCEDURE_FILE, type OpenApiFragment } from "./index.js";

const readApiFile = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../../api/${name}`, import.meta.url), "utf8"));

describe("buildOpenApiDocument after the shared package loads first", () => {
  it("equals the committed document", () => {
    const fragment = readApiFile(ROUTES_WITHOUT_PROCEDURE_FILE) as OpenApiFragment;

    const document = JSON.parse(JSON.stringify(buildOpenApiDocument(fragment)));

    expect(document).toEqual(readApiFile("openapi.json"));
  });
});

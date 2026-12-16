import { describe, expect, test } from "vitest";
import { APPLICATION_MAPPING } from "./application";
import { AUTOTEST_MAPPING } from "./autotest";
import { CODEBASE_COMMON_LANGUAGES } from "./index";
import { LIBRARY_MAPPING } from "./library";

describe("codebase mappings", () => {
  test("offers only Gin and Operator SDK for Go applications", () => {
    expect(Object.keys(APPLICATION_MAPPING.go.frameworks)).toEqual(["gin", "operator-sdk"]);
  });

  test("offers only the supported Java versions", () => {
    expect(Object.keys(APPLICATION_MAPPING.java.frameworks)).toEqual(["java17", "java21", "java25"]);
    expect(Object.keys(LIBRARY_MAPPING.java.frameworks)).toEqual(["java17", "java21", "java25"]);
    expect(Object.keys(AUTOTEST_MAPPING.java.frameworks)).not.toContain("java11");
  });

  test("offers only .NET 10.0 for C# applications and libraries", () => {
    expect(Object.keys(APPLICATION_MAPPING.csharp.frameworks)).toEqual(["dotnet-10.0"]);
    expect(Object.keys(LIBRARY_MAPPING.csharp.frameworks)).toEqual(["dotnet-10.0"]);
    expect(APPLICATION_MAPPING.csharp.frameworks["dotnet-10.0"].name).toBe(".NET 10.0");
  });

  test("has no Groovy pipeline language", () => {
    expect(Object.keys(LIBRARY_MAPPING)).not.toContain("groovy-pipeline");
    expect(Object.values(CODEBASE_COMMON_LANGUAGES)).not.toContain("groovy-pipeline");
  });
});

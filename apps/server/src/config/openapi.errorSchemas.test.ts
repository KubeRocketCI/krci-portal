import { describe, expect, it } from "vitest";
import { TRPCError } from "@trpc/server";
import { TRPC_ERROR_CODES_BY_KEY } from "@trpc/server/rpc";
import {
  HttpCancelledError,
  HttpNetworkError,
  HttpNotConfiguredError,
  HttpStatusError,
  HttpTimeoutError,
} from "@my-project/trpc";
import { readCommittedDocument } from "./__fixtures__/committedDocument.js";
import { restErrorResponse } from "./rest-errors.js";

const document = readCommittedDocument();
const documentText = JSON.stringify(document);

/** Mirrors tRPC wrapping a thrown non-TRPCError inside a procedure. */
const wrapped = (cause: unknown) =>
  new TRPCError({ code: "INTERNAL_SERVER_ERROR", cause });

const ERRORS: Array<[string, unknown]> = [
  ...Object.keys(TRPC_ERROR_CODES_BY_KEY).map((code): [string, unknown] => [
    `TRPCError ${code}`,
    new TRPCError({ code: code as TRPCError["code"] }),
  ]),
  [
    "upstream status",
    wrapped(
      new HttpStatusError({
        service: "SonarQube",
        url: "https://sonar.example.com/api",
        status: 500,
        statusText: "Internal Server Error",
        body: "",
      })
    ),
  ],
  ["upstream unreachable", wrapped(new HttpNetworkError("SonarQube"))],
  ["upstream timeout", wrapped(new HttpTimeoutError("SonarQube", 1, true))],
  [
    "integration not configured",
    wrapped(new HttpNotConfiguredError("SonarQube")),
  ],
  ["request cancelled", wrapped(new HttpCancelledError("SonarQube"))],
  ["handler abort", new DOMException("aborted", "AbortError")],
  ["any other error", new Error("boom")],
];

describe("error schemas of packages/trpc/api/openapi.json", () => {
  it.each(ERRORS)(
    "%s: the document has the envelope schema of the status the REST layer sends",
    (_, error) => {
      const { status, body } = restErrorResponse(error);

      expect(
        document.components.schemas[`error.${body.error.code}`]?.title
      ).toBe(`${body.error.code} error envelope (${status})`);
    }
  );

  it.each([
    "codebase_not_found",
    "codebase_branch_not_found",
    "codebase_branch_ambiguous",
    "codebase_branch_not_ready",
  ])("the document does not hold the tag %s of contract version 1", (tag) => {
    expect(documentText).not.toContain(`"${tag}"`);
  });

  it("the document does not hold the tag branch_not_specified of contract version 2", () => {
    expect(documentText).not.toContain('"branch_not_specified"');
  });
});

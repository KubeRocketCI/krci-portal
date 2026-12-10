import type { InfiniteData, QueryClient } from "@tanstack/react-query";
import {
  CODEBASE_SCAN_LEVELS,
  codebaseBranchFindingsInputSchema,
  codebaseBranchFindingsSchema,
  codebaseFindingsSchema,
  scanFindingsInputSchema,
  scanFindingsSchema,
  type CodebaseBranchFindings,
  type CodebaseBranchFindingsInput,
  type CodebaseFindings,
  type ScanFindings,
  type ScanFindingsInput,
} from "@my-project/shared";
import { codebaseBranchFindingsKey, type BranchPage } from "../hooks/useCodebaseBranchFindings";
import { codebaseFindingsKey } from "../hooks/useCodebaseFindings";
import { scanFindingsKey } from "../hooks/useScanFindings";
import testbed from "./testbed.json";

/** Namespace of the codebases the fixtures were recorded for. */
export const TESTBED_NAMESPACE = "krci";

/** A codebase of the testbed: the summary of its scans, the pages of its other branches, and the pages of findings that a row opens. */
export interface RecordedCodebase {
  summary: CodebaseFindings;
  branchFindings: { input: CodebaseBranchFindingsInput; output: CodebaseBranchFindings }[];
  scanFindings: { input: ScanFindingsInput; output: ScanFindings }[];
}

/**
 * Answers of `getCodebaseFindings`, `getCodebaseBranchFindings` and `getScanFindings` recorded on the testbed by
 * packages/trpc/scripts/record-codebase-findings-fixtures.ts, checked against the schemas of the procedures.
 */
export function recordedCodebase(scenario: keyof typeof testbed): RecordedCodebase {
  const { summary, branchFindings, scanFindings } = testbed[scenario];

  return {
    summary: codebaseFindingsSchema.parse(summary),
    branchFindings: branchFindings.map(({ input, output }) => ({
      input: codebaseBranchFindingsInputSchema.parse(input),
      output: codebaseBranchFindingsSchema.parse(output),
    })),
    scanFindings: scanFindings.map(({ input, output }) => ({
      input: scanFindingsInputSchema.parse(input),
      output: scanFindingsSchema.parse(output),
    })),
  };
}

/** Puts the recorded answers in the query cache under the keys of the hooks; the pages of other branches as they load. */
export function seedCodebaseFindings(codebaseName: string, recorded: RecordedCodebase) {
  return (queryClient: QueryClient) => {
    const codebase = { namespace: TESTBED_NAMESPACE, name: codebaseName };
    queryClient.setQueryData(codebaseFindingsKey(codebase), recorded.summary);
    for (const level of CODEBASE_SCAN_LEVELS) {
      const loaded = recorded.branchFindings.flatMap(({ input, output }) =>
        input.level === level && output.state === "data" ? [{ page: input.page, output }] : []
      );
      if (loaded.length > 0) {
        const otherBranches = recorded.summary.state === "data" ? recorded.summary.otherBranches : [];
        queryClient.setQueryData<InfiniteData<BranchPage, number>>(
          codebaseBranchFindingsKey({ ...codebase, level }, otherBranches),
          {
            pages: loaded.map(({ output }) => output),
            pageParams: loaded.map(({ page }) => page),
          }
        );
      }
    }
    for (const { input, output } of recorded.scanFindings) {
      queryClient.setQueryData(scanFindingsKey(input), output);
    }
  };
}

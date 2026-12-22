---
name: pipeline-runs
description: "PipelineRuns and TaskRuns across the cluster and Tekton Results: status, times, logs, lists, filters, CEL, start, stop and rerun. Load before server or client code that reads or creates a run."
---

# PipelineRuns and TaskRuns

Read first, and record a change of the subject there:

- Store selection, list fields, filters, logs or access: `docs/adr/0005-pipelinerun-facade-over-live-store-and-archive.md`.
- Rerun: `docs/adr/0008-rerun-of-a-superseded-build-deploy-or-clean-run-is-refused.md`.

## Code paths

- Reads: REST goes through `packages/trpc/src/facades/pipelineRun/`. The PipelineRun pages of the browser do not: the list merges a live watch with raw run history reads (`apps/client/src/modules/platform/tekton/hooks/useUnifiedPipelineRunList/index.ts`), the details page reads the run history after a 404 of the cluster. Make a change of what a run shows in both paths, or rule one out.
- Run history reads have no namespace check, by decision (ADR 0005).
- Writes: the browser calls the PipelineRun procedures only for stop and the one-click build. It creates each other run from a draft builder of shared through the generic K8s create: a guard in a PipelineRun procedure does not reach it. A browser Rerun has no guard, by decision (ADR 0008).

## Status and times

- Status: `getPipelineRunStatus` and `getTaskRunStatus` of shared, not the raw condition.
- Start of a Step: `getTaskRunStepStartedAt`, with the unchanged Steps of the TaskRun status. The raw start can be the container start, before the Step runs.
- Order of live and archived runs together: `pipelineRunTimeMs`. For an archived list item it is the end of the first Task, not the start of the run.

## Archived list items

- An archived list item has no params, results, Pipeline spec or child references. Treat an empty field as unknown and read the run for the value.
- It holds only the labels and Git annotations that the Result adapter of shared copies: add a new one there. A label, in the item or in a CEL clause, also needs the watcher flag of ADR 0005.

## Filters and CEL

- A new list filter has two forms. Cluster: a label selector, or a match in memory when the value is not a label. Run history: a CEL clause.
- Build CEL text with `toCELStringLiteral` and the clause builders next to it in `packages/shared/src/models/tektonResults/celFilter.ts`. The validator of that file runs on the filter input of a tRPC procedure and again in the Tekton Results client: keep both.
- A value that a CEL literal cannot hold: skip the run history query, or match the answer in memory. A dropped clause alone widens the result.

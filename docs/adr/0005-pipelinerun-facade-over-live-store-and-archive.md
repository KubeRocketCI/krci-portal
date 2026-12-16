# PipelineRun operations go through one facade over the live store and the archive

A PipelineRun is in two stores. The cluster holds a run from its start until the Tekton Results watcher deletes it after `-completed_run_grace_period`. Tekton Results holds a run only after its end, because the watcher runs with `-disable_storing_incomplete_runs`. Neither store alone can find a run in progress and a run of the day before. The task routes under `/rest/v1/pipelineruns` read and write through one facade module in `packages/trpc`. The facade selects the store by the state of the run and returns one PipelineRun object. The contract shows the store only in the field `origin`: no result identifier, no record identifier, no CEL filter.

| Function | Store |
|---|---|
| Run in progress: status, Tasks, Steps | Cluster |
| Ended run: status, Tasks, Steps, results | Tekton Results; the cluster copy only until Tekton Results has the run |
| Step logs | Tekton Results |
| Build, stop, the build in progress check | Cluster |

## Considered Options

- Tekton Results only: a run in progress does not exist for the API.
- Cluster only: a run disappears after the grace period.
- A fallback from the cluster to Tekton Results in each call: two log sources, and the gap between pod deletion and the archived log in each caller.
- Tekton Results as the one store, with the watcher set to store runs in progress: more database writes and an unknown delay; breaks on a cluster with the current watcher flags.
- Raw routes for each store, merged by each client: the state before this decision; the CLI, the Portal UI and the agent review runs code each held a merge.

## Consequences

- The key of a run is namespace and name. In a list, a run name that exists in both stores resolves to the cluster copy; a read of an ended run gives the run history copy that the watcher names on the cluster copy. The field `origin` shows which copy.
- A list filter has two forms: a label selector for the cluster and a CEL expression for Tekton Results. Both forms are in the facade. The CEL form of `project`, `branch`, `type`, `deployment` and `environment` needs the run labels in the watcher flag `-summary_labels`; a label that is not in it gives no archived run. The fields `deployment` and `environment` of an archived list item come from the same Result annotations: without the label in the flag they are null in a list and set in a read.
- The source branch of a change is the key `app.edp.epam.com/git-branch` of the result annotation, on the two stores, only for a run with a change number: a run that the Portal starts has the Branch that it builds under that key. A Gerrit change has no source branch: its run has the key `app.edp.epam.com/git-patchset-number`, and `FETCH_HEAD` or the target branch under the branch key. The filter `sourceBranch` compares the field of each run in memory; a CEL clause on the key makes the run history read smaller. A branch name with a quote cannot go into a CEL literal: such a filter has no clause and reads each archived run of the Project.
- The list sort key of a live run is its creation time; of an archived run, the Result `create_time`: the end of its first Task. Tekton Results has no creation time of the run; it orders by `create_time`, `update_time` and the summary times, and `summary.start_time` is NULL on rows written before v0.20. An archived run can sort above a live run that started before its first Task ended, so the first item of a change can be the run of an older Revision; the Caller compares `commitSha`.
- A list cursor holds the sort key, the last live name and the place of the last archived run in the order of Tekton Results (`create_time` desc, then uid desc), not a Tekton Results page token: each page reads both stores again from that place, so a run archived between two pages is not given twice. A live run not given yet that leaves the cluster between two pages, with a Result `create_time` above the cursor key, is not given.
- Of archived runs with one name, a list gives the newest in the order of Tekton Results, also across pages, as the read of a run does.
- A list reads the status of an archived run from the Result summary; the read of a run reads it from the record. The watcher gives the summary status UNKNOWN to each end reason outside its lists (`CouldntGetPipeline`, `PipelineValidationFailed`, `CreateRunFailed`) and sets `summary.end_time` only on an ended run: a summary with status UNKNOWN and an end time is `Failed`, in the item and in the filter `status=Failed`. Tekton Results before v0.20 set no end time on a failed run: such a row with status UNKNOWN is `Unknown` in a list and `Failed` in a read. A summary status that the Portal does not know is `Unknown`, also with an end time, in the item and in the filter `status=Unknown`; the `tektonResults.getPipelineRunResults` procedure gives it as `UNRECOGNIZED`.
- Tekton Results CEL has no test for a missing end time. The filter `status=Unknown` reads each Result with status UNKNOWN and drops the ended ones: a page can be empty and still have a cursor.
- The live copy wins only over archived runs that the label selector of the list also returns. A list filtered by Project, type, Deployment or Environment can give an archived run whose name a live run of another selection holds; the read of that name gives the live run. Run names carry the Project and the type in their `generateName` prefix, so this needs a hand-made name.
- Tekton Results reads use the portal ServiceAccount token for each authenticated caller, with no namespace check: the platform has no tenants. A caller with no `get` or `list` right on PipelineRuns reads an archived run and its logs. SonarQube, Dependency-Track and DefectDojo follow the same rule.
- Live store reads keep Kubernetes RBAC. When the cluster refuses the caller (403), the read of a run comes from Tekton Results; a run that Tekton Results does not have keeps the 403, because it can be live. The list, the read of a live run, the build and the start give that caller 403 `permission_denied`; the list reads the cluster first and then gives no archived run. The start checks the create right before its reads, also on a dry run; the build skips the check on a dry run.
- Without `TEKTON_RESULTS_URL` or with a failed Tekton Results read, a list gives the cluster runs and the archive state `notConfigured` or `unreachable`.
- Step logs of a run in progress, and of an ended run that Tekton Results does not have yet, are not available through the facade: the logs call gives the log state `notReady`. Without `TEKTON_RESULTS_URL` the logs call gives `archive_not_configured`, also for a live run.
- The watcher sends no content for a log of zero bytes, so its Log record keeps `isStored` false and `GetLog` answers 404 (Tekton Results v0.20.0 `pkg/logs/writer.go`, `v1alpha2/logs.go`). A record that the watcher has created and not yet filled looks the same. Up to 30 s after the end of a TaskRun, the logs call gives `notArchivedYet` for a missing or zero-byte Log record, and up to 30 s after the end of a PipelineRun for a run that Tekton Results does not have; after that, `logNotStored` or `empty`.
- The `tektonResults` tRPC procedures that the browser calls are the raw Tekton Results surface and do not use the facade. They have no REST route.
- `TektonReviewRunSource` reads through the facade.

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
- A list filter has two forms: a label selector for the cluster and a CEL expression for Tekton Results. Both forms are in the facade. The CEL form of `project`, `branch`, `type`, `deployment` and `environment` needs the run labels in the watcher flag `-summary_labels`; a label that is not in it gives no archived run.
- The list sort key of a live run is its creation time; of an archived run, the Result `create_time`: the end of its first Task. Tekton Results has no creation time of the run; it orders by `create_time`, `update_time` and the summary times, and `summary.start_time` is NULL on rows written before v0.20. An archived run can sort above a live run that started before its first Task ended, so the first item of a change can be the run of an older Revision; the Caller compares `commitSha`.
- A list cursor holds the sort key, the last live name and the place of the last archived run in the order of Tekton Results (`create_time` desc, then uid desc), not a Tekton Results page token: each page reads both stores again from that place, so a run archived between two pages is not given twice. A live run not given yet that leaves the cluster between two pages, with a Result `create_time` above the cursor key, is not given.
- Of archived runs with one name, a list gives the newest in the order of Tekton Results, also across pages, as the read of a run does.
- The live copy wins only over archived runs that the label selector of the list also returns. A list filtered by Project, type, Deployment or Environment can give an archived run whose name a live run of another selection holds; the read of that name gives the live run. Run names carry the Project and the type in their `generateName` prefix, so this needs a hand-made name.
- Tekton Results reads use the portal ServiceAccount token for each authenticated caller, with no namespace check: the platform has no tenants. SonarQube, Dependency-Track and DefectDojo follow the same rule.
- Live store reads keep Kubernetes RBAC. When the cluster refuses the caller (403), the read of a run comes from Tekton Results; a run that Tekton Results does not have keeps the 403, because it can be live.
- Without `TEKTON_RESULTS_URL` or with a failed Tekton Results read, a list gives the cluster runs and the archive state `notConfigured` or `unreachable`.
- Step logs of a run in progress, and of an ended run that Tekton Results does not have yet, are not available through the facade.
- The routes under `/rest/v1/pipeline-runs` and `/rest/v1/task-runs` are the raw Tekton Results surface and do not use the facade.
- `TektonReviewRunSource` reads through the facade.

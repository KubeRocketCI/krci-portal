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

- The key of a run is namespace and name. A run name that exists in both stores resolves to the cluster copy.
- A list filter has two forms: a label selector for the cluster and a CEL expression for Tekton Results. Both forms are in the facade.
- Tekton Results reads use the portal ServiceAccount token for each authenticated caller, with no namespace check: the platform has no tenants. SonarQube, Dependency-Track and DefectDojo follow the same rule.
- Live store reads keep Kubernetes RBAC. When the cluster refuses the caller (403), the read of a run comes from Tekton Results; a run that Tekton Results does not have keeps the 403, because it can be live.
- Without `TEKTON_RESULTS_URL` or with a failed Tekton Results read, a list gives the cluster runs and the archive state `notConfigured` or `unreachable`.
- Step logs of a run in progress, and of an ended run that Tekton Results does not have yet, are not available through the facade.
- The routes under `/rest/v1/pipeline-runs` and `/rest/v1/task-runs` are the raw Tekton Results surface and do not use the facade.
- `TektonReviewRunSource` reads through the facade.

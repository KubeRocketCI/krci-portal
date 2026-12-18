# A Rerun of a superseded Build, Deploy or Clean run is refused

A Rerun copies its Source run: the same Pipeline, params, labels and workspaces. After a newer run of the same Branch or Environment exists, the copy repeats an old request with no notice:

- A Rerun of an old GitLab Build run builds the commit of the Source run. It records a new Version of an old commit. GitHub runs and runs that the Portal started build the current head of the Branch.
- A Rerun of an old Deploy run deploys the old Application versions: a rollback with no notice. A Rerun of an old Clean run has the same problem.

The Rerun route of the REST API refuses a Rerun of a superseded run. The way out is a new run: the build route of the Branch (`POST /rest/v1/projects/{project}/branches/{branch}/builds`), the deploy route of the Environment, or a Rerun of the newest run. The Portal browser is not guarded: "Run again" and "Run with params" create the run with the shared builder, and the run list shows the newer runs to the user.

Only Build runs are guarded. A superseded run is a Build run with a newer Build run of the same Branch.

| Source run | Refused when | Tag, status |
|---|---|---|
| Build run with a Project label and a Branch label | The Project or the Branch of the labels does not exist, or a label is not a label value | `project_not_found`, `branch_not_found`, 404 |
| | The Branch is not ready | `branch_not_ready`, 409 |
| | The Branch is stale | `branch_stale`, 409 |
| | A Build run of the Branch is in progress or cancelling, the Source run included | `build_in_progress`, 409 |
| | A Build run of the Branch has a later creation time, live or archived | `rerun_superseded`, 409 |
| Build run with no Project label or no Branch label; Review, Security, Release and Tests run; run with no type label | Never | |

The guards run in this order, after the dry run answer. A dry run is not refused. The first four rules are those of the build route; the ready, stale and in-progress rules are one function for both routes. A Caller without the `get` right on Projects or the `list` right on Branches or PipelineRuns gets 403 `permission_denied`.

## Considered Options

- No guard: the state before this decision.
- Refuse a Rerun of each run that is not the newest of its type: a Rerun of an older Review run is correct, because a Review run belongs to a Revision.
- An input `force` that skips the refusal: an agent sets it with no decision of the user, and the build route is the way out.
- Rewrite the Source run to the current head of the Branch: it breaks the Rerun of the Glossary, the same params.
- A guard in the shared builder `createRerunPipelineRun`: it changes the Portal browser.
- A warning next to the new run in the answer: a client ignores an unknown response field.

## Consequences

- "Newer" is a strictly later creation time. A live run has `metadata.creationTimestamp` (one second). An archived run has the Result `create_time` in the list: the end of its first Task (ADR 0005). Two runs of one second are not ordered, and the Rerun passes. When builds overlap, a refusal can name an archived run that was created before the Source run.
- The check reads the list of the Build runs of the Branch, newest first. The first run that is not the Source run decides. The archived copy of the Source run is skipped: it can sort above the creation time of the Source run, and a live run created after the Source run can sort below it. A Source run with no creation time takes its start time; with neither, its time is 0 and each other Build run of the Branch is newer.
- A read of the list gives a page with no run and a cursor when it dropped each row. The check follows the cursor up to a read limit and a time limit of 10 s, then logs and lets the Rerun pass.
- A run history that is not configured or that fails gives the live runs only. The check logs the fault under the request id, and the Rerun goes on. An archived Source run with a failed run history is the 503 `archive_unreachable` of its read.
- The archived Build runs of the Branch need the Project, the type and the Branch labels in the watcher flag `-summary_labels` (ADR 0005). Without the Branch label the check sees the live runs only.
- A Rerun of a Build run with both labels reads the Project (`get`), the Branches (`list`) and the PipelineRuns (`list`) with the token of the Caller. A Rerun of another run type reads none of them.
- The list and the create are two calls: two Reruns at once can both pass, as two builds can with the build route.
- A second Rerun of one Source run is refused after the first Rerun exists: `build_in_progress` while the first runs, then `rerun_superseded`. A Rerun of the newest Rerun passes.
- A Build run with a Branch label and no Project label has no guard. The builder of the Portal and the build TriggerTemplates of edp-tekton set both labels.

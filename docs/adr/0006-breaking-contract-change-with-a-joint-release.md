# A breaking change of the REST contract needs a joint release of the Portal, the CLI and the MCP server

The contract document `packages/trpc/api/openapi.json` has two clients outside this repository: the `krci` CLI and the MCP server. Each generates its Go client from a byte copy of the document at one Portal commit. The first rule of the contract was "additive changes only". The rule is now: a breaking change of the contract is permitted when the Portal, the CLI and the MCP server release together. The path prefix stays `/rest/v1`. The breaking check of CI stays on.

| Change | `info.version` | Breaking check |
|---|---|---|
| New route, new optional input, new response field, new error tag | next minor | no finding |
| Removed or renamed route, field, enum value of an input or of a response property, error tag; a new required input | next major | ERR, until one line of `.oasdiff-err-ignore.txt` for each finding accepts it (`oasdiff`: one finding for each operation that sends the changed part) |

## Considered Options

- Additive changes only: a wrong name stays in the contract. The error tags said `codebase` while the fields and the messages say Project and Branch.
- A new path prefix `/rest/v2` for each break: two sets of routes in the server and two generated clients in the CLI and the MCP server, for clients that release from the same platform version.
- The old and the new name together for one release: the error envelope has one `reason`; a second field is a contract part with its own removal.
- Breaks with the breaking check off: a break is not a recorded decision.

## Consequences

- `info.version` is the contract version. The path prefix is not: `/rest/v1` serves contract version 3.
- A client reads the contract version of a running Portal from `contractVersion` in the answer of `GET /rest/v1/config`. An answer with no `contractVersion` comes from a Portal before contract version 2.5.0. A production Portal does not serve `/rest/v1/openapi.json`.
- A break has three records: the major version, the entry in `.oasdiff-err-ignore.txt`, and in the pull request each use of the changed part in `cli` and `krci-mcp-server`. The ignore file holds findings against the last release tag (`err-ignore-base` in `.oasdiff.yaml`) and is emptied at the next release tag.
- A released CLI or MCP server against a Portal of a later major version is not supported. Example for version 2, on `krci project build` of the released CLI: a 404 with a tag that it does not know is "project not found", also for a wrong Branch; a Branch that is not ready is a general platform reject, not its own error. The MCP server passes the error object unchanged.
- A client outside these three gets no period with the old and the new form. `info.version` is its notice.
- `oasdiff` does not compare the `x-krci-reasons` extension, which holds the error tags. `scripts/openapi-breaking.sh` compares the tags: a tag of the last release that the document does not have is an ERR. A new tag is no finding: by the rule in the document description, a client accepts a value that it does not know.
- `.oasdiff-levels.txt` gives a removed enum value of a response property the level ERR (`oasdiff` default: INFO).
- `oasdiff` gives a removed `oneOf` or `anyOf` member of a response the level INFO, so the breaking check does not fail on a removed member.
- A 200 answer that becomes a union only for a new opt-in query value is a minor version. Condition: each earlier request gets a byte-equal answer, and a route test pins it. `oasdiff` does not link the answer to the query: its ERR findings go into the ignore file for that operation only. A generated client gets new type names for that answer at its next copy of the document; its run time does not change. The 4.0.0 change was major: it changed the generated form of each nullable value, enum and union in the document, for each operation.
- The Portal UI is not a client of the tags: it shows the message of the tRPC error.
- Contract version 2.0.0, the first break: `codebase_not_found`, `codebase_branch_not_found`, `codebase_branch_ambiguous` and `codebase_branch_not_ready` are `project_not_found`, `branch_not_found`, `branch_ambiguous` and `branch_not_ready`, in the error envelope and in the sca 404. The HTTP status and the message of each tag are those of version 1.
- Contract version 2.6.0: the Branch field `stale` and the tag `branch_stale` (409) of the build call. The meaning of the Branch field `available` changes: false also for a stale Branch with the status `created`, as the build call refuses its build. A minor version: no client reads `available` of a Branch (the CLI reads it of Projects, Deployments and Environments; the MCP server reads none). A released CLI shows `branch_stale` as a general platform reject with the message of the Portal.
- Contract version 3.0.0: the routes follow ADR 0007. The routes `POST /pipelineruns/start`, `/build`, `/stop`, `GET /sca/{get,list,components,findings}`, `GET /sonar/{get,list,gate,issues}` and the Tekton Results routes (`/pipeline-runs…`, `/task-runs/…`) are removed and answer the JSON 404; the noun routes replace them. The tag `branch_not_specified` is removed: the Branch is a path part of the SCA routes. The SCA routes have no 404: a Project or a Branch that Dependency-Track has no project for gives 200 with the status `NONE`. `POST /resources/get` and `/list` stay. The ignore file holds one line for each finding against `v0.10.0`.
- Contract version 3.1.0: the route `POST /projects/{project}/branches` and the tag `branch_exists` (409). A new route and a new tag: a minor version.
- Contract version 4.0.0: the document is OpenAPI 3.1 (Zod 4, `zod-openapi` 5). A nullable value is `anyOf` with `null`, a one-value enum is `const`, a union of objects is `oneOf`. The wire format does not change. A generator that reads OpenAPI 3.0 only fails on the document: `oapi-codegen` v2.9.0 or later reads it, `cli` and `krci-mcp-server` pin it with the Portal commit of this version. The ignore file holds one line for each finding against `v0.11.0`.
- Contract version 4.2.0 adds the PipelineRun Rerun route and the `param_not_declared` error tag.
- Contract version 4.3.0 adds the error tag `rerun_superseded` (409) and the 409 answer of the Rerun route for a Build run (ADR 0008). A released CLI or MCP server does not call the Rerun route.
- Contract version 4.4.0 adds the error tag `deploy_in_progress` (409) and the 409 answers of the Rerun route for a Deploy run and a Clean run (ADR 0008).
- Contract version 4.5.0 adds the route `GET /deployments/{deployment}/environments/{environment}/projects`: the deployed state of an Environment. The permission_denied resources gain `Applications`, `QuickLinks` and `Versions`.
- Contract version 4.6.0 adds the PipelineRun fields `autoDeploy` and `versions`. No released client reads them.
- Contract version 4.7.0 adds the PipelineRun field `gitTag`. The `commitSha` of a Build run gains the `fetch-repository` result as a second source. No released client reads them.
- Contract version 4.8.0 adds the query `view` to `GET /pipelineruns/{name}`: `full` (default) and `basic` (`PipelineRunBasic`). The 200 answer is a union of the two. The answer with no `view` does not change and is byte-equal to the answer with `view=full`. The ignore file holds one line for each finding of that operation against `v0.11.0`. The CLI and the MCP server read the run into their own types; their tests and the MCP query struct use the generated names and change with their next copy of the document.
- Contract version 4.9.0 adds the route `GET /branches`: the Branches of every Project of a namespace that have one Git branch name, each with `lastBuildRun`. No released client reads it.
- Contract version 4.10.0 adds the route `POST /deployments/{deployment}/environments/{environment}/deploys` and the tags `deploy_template_not_found`, `deploy_template_misconfigured`, `project_not_in_deployment`, `project_version_missing` and `version_not_found`. No released client reads them.
- Contract version 4.11.0: the meaning of the Step field `startTime` of `GET /pipelineruns/{name}` changes. It is the time at which the Step starts to work, as in the Portal UI, not the start of its container. It is null for a Step that waits and for a Step that an earlier failure or a stop kept from running. A minor version: the field was nullable before, and no released client calculates with it (the CLI passes it on in its JSON output).

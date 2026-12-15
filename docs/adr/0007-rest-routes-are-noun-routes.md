# Routes of the REST contract are noun routes

The path of a route names a resource. The HTTP method gives the action. No path has a verb, `GET` routes included. The routes for Projects, Branches, Deployments, Environments and the reads of PipelineRuns follow this rule (`GET /rest/v1/projects/{project}/branches/{branch}`).

| Change | Route form |
|---|---|
| Read | `GET` on the collection or the item |
| Create | `POST` on the collection of the resource |
| Change of fields | `PATCH` on the item |
| Remove | `DELETE` on the item |
| Another action | A create of a noun, or a change of a field |

- A resource that belongs to a Branch is under `/projects/{project}/branches/{branch}/…`.
- Every route uses `registerProcedureRoute` and `meta.openapi`. No hand-written route, no hand-written part of the contract document.

## Considered Options

- Verb routes (`POST /branches/create`, `GET /sca/get`): each action adds a path, and a client cannot derive a create path from the read path.
- Verbs as a custom-method suffix (`…/pipelineruns:start`): a verb form for a plain create.
- Both forms for each route: two paths with one behaviour.
- Noun routes for new routes only: the contract keeps two patterns.

## Consequences

- Routes that break the rule: `POST /pipelineruns/start`, `/build`, `/stop`; `GET /sca/{get,list,components,findings}`; `GET /sonar/{get,list,gate,issues}`; `POST /resources/{get,list}`. Routes that break the registration rule: `GET /config`, `GET /config/oidc` and the deprecated Tekton Results routes (`/pipeline-runs…`, `/task-runs/…`).
- Contract 3.0.0 (ADR 0006) applied this decision: the routes of the two lists above, except `POST /resources/{get,list}`, are moved or removed, and every other route uses `registerProcedureRoute`.
- These routes move in one release, contract 3.0.0 (ADR 0006): the Portal, the CLI and the MCP server release together. The old routes are removed in that release, with no deprecated period. The exact paths are in the spec of that release.
- The deprecated Tekton Results routes are removed with no replacement: the `pipelineruns` routes replace them.
- `POST /resources/get` and `/list` stay in contract 3.0.0. They are the one exception to this ADR. The CLI commands `env projects`, `env pods`, `env events`, `project versions` and `project deployments` read through them, and no noun route serves that data yet. They are removed in the release that ships those noun routes.
- A stop is a change of a field: `PATCH /pipelineruns/{name}` with a `state` field. The stop of a list of runs in one call leaves the contract.
- The Branch create is a noun route from its first release: `POST /rest/v1/projects/{project}/branches`. The deploy route and the Run again route follow this ADR.
- A new noun route is a minor contract version.

---
name: rest-contract
description: "The public REST API under /rest/v1: add or change a route, an error tag or a response field, bump the contract version, clear a breaking-change finding. Load when a change touches `meta.openapi` or `openapi.json`."
---

# REST contract

A change of what an existing route accepts or answers, or of an error tag, takes steps 5 to 7.

## Add a route

1. Name it by `docs/adr/0007-rest-routes-are-noun-routes.md`. Done: the path has GLOSSARY nouns and no verb.
2. Write the procedure with `meta.openapi` and an output schema. Copy a read from `packages/trpc/src/routers/environment/procedures/projects/index.ts`, a create from `packages/trpc/src/routers/pipelineRun/procedures/build/index.ts`. Reuse the shapes of `packages/trpc/src/schemas/`.
   - List `errorResponses` in full: the default has no 409, and no 404 for a POST. A route over an external service also answers 502, 503 and 504.
   - Give a query number or boolean its plain schema type: the route converts the string.

   Done: `errorResponses` has each status that the procedure raises.
3. A route over the Kubernetes API: rethrow each error through `toPublicApiError`. It does not convert a raw Kubernetes error, which then answers 500: wrap each direct Kubernetes call in `withAccess` or a lookup helper. These helpers and the default namespace sit in `packages/trpc/src/routers/pipelineRun/`: import them from there in any router. Done: no direct call is unwrapped.
4. Add the dot path of the procedure to `PROCEDURE_ROUTES` in `apps/server/src/config/openapi.ts`. The method and the path come from `meta.openapi`: no route of the contract has a path string of its own, and the exception in ADR 0007 takes no new route. A route outside the contract goes into `ROUTES_OUTSIDE_CONTRACT` of `apps/server/src/config/openapi.routes.test.ts` with its reason. A new context field: `trpc-procedures`. Done: the route is in one of the two lists.
5. Bump `CONTRACT_VERSION` by the table in `docs/adr/0006-breaking-contract-change-with-a-joint-release.md`. Done: that ADR has a bullet for the new version.
6. Regenerate the document (`CLAUDE.md`), then run `bash scripts/openapi-breaking.sh`. It needs `oasdiff`; if that is missing, report the check as not run: CI runs it. With no release tag in the clone it compares nothing and still exits 0. Done: it prints the base tag and exits 0, and the test file of step 4 passes.
7. Test the route: `testing`.

## Error tags

- REST never sends the procedure message: the client gets the public text of the tag. A case that a client must tell apart needs its own tag.
- A new tag goes into `packages/trpc/src/utils/restErrorReason/index.ts`. `tsc` reports each missing place except the switch in `toRestErrorReason`: without its case the answer has no tag, and only the unit test tells.
- A param that fails its schema (a URL, a text with spaces) replaces the text with the status phrase, and only the log tells. Assert the text in the route test.

## Breaking finding

1. Make the change additive if it can be. Done: the script has no finding.
2. If the break must stay, it needs a joint release: ask the owner. Then make the three records of ADR 0006. Done: the script passes with the ignore entries, and the uses in the two client repositories are listed for the pull request.

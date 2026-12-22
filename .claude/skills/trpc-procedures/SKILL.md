---
name: trpc-procedures
description: "tRPC server work: procedures, routers, request context, server errors, clients of external services, and calling a procedure from the browser. Load to add or change any of these. Routes under /rest/v1: rest-contract."
---

# tRPC procedures

## Errors

- `UNAUTHORIZED` tells the browser that the portal session ended: it opens the login page. Throw it for a session fault only. `withTRPCErrors` turns an upstream 401 into `FORBIDDEN`.
- The message of a 4xx reaches the browser as written: write it as public text.
- In a catch around a K8s call, use `rethrowOrHandleK8sError`. `handleK8sError` alone turns a tRPC error that you threw yourself into a 500.
- In `apps/server/`, match an error or a schema of shared or zod by its fields, not with `instanceof`: trpc can load another copy.

## Paths and order

- Build a K8s API path that holds an input value with `createCustomResourceURL`. It refuses `..`, which URL encoding lets through.
- New code in trpc or shared sorts names with `compareNames`, not `localeCompare`: server and browser must order the same way.

## Context and sessions

- An optional context field compiles when a caller of the context factory omits it, and reads as absent there. The callers: the production and the development server, and `apps/server/src/config/openapi.ts` for REST.
- A ServiceAccount session has no portal role, whatever its groups.
- The portal also runs with no `OIDC_*` variable: auth code must not require one.

## External service

- Build the client on `createHttpService` and give each JSON read a response schema: without one the body is cast, not checked.
- Wrap the client in `withTRPCErrors` when its procedures do not catch. Without it, the browser gets a 500 for each upstream status.
- Not configured: `notConfiguredError` answers 503 on REST, but a plain 500 in the browser. A browser panel over an optional service gets a state in the answer, for not configured and for unreachable; the server logs the fault. Exemplar: `packages/trpc/src/clients/defectDojo/index.ts`.
- A new env variable also goes into `deploy-templates/values.yaml` (a secret as a comment only), then `make helm-docs`, and into the example env file at the repository root.
- A JSON fixture that a script in `packages/trpc/scripts/` writes is recorded again with that script, not edited.

## Browser side

- Call procedures through the vanilla client inside React Query hooks. `@trpc/react-query` is installed and unused.
- App query defaults: 5 minutes stale, and no refetch on mount, not even of an invalidated query. A query that must be fresh on each visit sets `refetchOnMount: "always"`; `true` refetches only stale data.
- Import from `@my-project/trpc` with `import type`. A value import passes `tsc` and fails the Vite build: a value for both sides goes into shared.

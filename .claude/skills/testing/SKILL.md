---
name: testing
description: "Writing or fixing a Vitest test or a Storybook story in any package: what to mock at each layer, which harness to use, and traps that make a test pass or fail wrongly."
---

# Testing

A passing test drops its console output. To see a debug print, add `--silent=false`.

## Client

- Harness: `apps/client/src/test/utils/` (query client, router, providers, story runner).
- Seam: mock the hook that gives the tRPC client, or seed the query cache. A feature component may mock the K8s hook of a kind. Exemplar: `apps/client/src/k8s/api/hooks/usePermissions/index.test.tsx`.
- The test router renders its content asynchronously: make the first query a `find*`, and wait for the first hook result.
- `TestProviders` sets the cluster store on mount, over values set before the render, and does not reset it. Pass the cluster name and namespaces as its props.
- A story asserts in CI only when a test runs it through `itRunsEachStory`. A play function in any other story proves nothing.

## trpc

- Seam: the procedure, called through `createCaller` on `createMockedContext`. Exemplar: `packages/trpc/src/routers/pipelineRun/procedures/start/index.test.ts`.
- Procedures build their own K8s client: mock its module. The client field of the mocked context has no effect.
- The mocked client constructor needs a `function`. With an arrow, `new` throws, the procedure answers 500, and a test that expects any error passes.
- Agent Substrate and review runs: put the memory adapter into the context, with no module mock (ADR 0003).
- Most clients of external services read the environment at module load: set the variable, reset modules, then import the client dynamically.

## Server

- Seam: HTTP, through `createRestTestApp`. It mocks no client: mock each trpc client module that the route calls, by its package specifier. Exemplar: `apps/server/src/config/openapi.environments.test.ts`.
- A new REST route has a test for success, for each documented error, and for invalid input.
- A test of a Kubernetes or upstream fault asserts `expectNoInternalText`. It looks for a fixed list of texts: put one of them into the mocked fault.

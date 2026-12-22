# Copies of the shared package

`@my-project/shared` resolves to a different copy in each runtime. Two copies are two module instances: a side effect or module state of one copy does not reach the other.

| Runtime | Resolves to | Set by |
| --- | --- | --- |
| trpc tests (vitest) | `packages/shared/src` | `resolve.alias` in `packages/trpc/vitest.config.ts` |
| `tsc` in trpc, server, client | `packages/shared/dist` | `paths` in each `tsconfig.json` |
| trpc source under `node --import tsx` (`pnpm generate:openapi`) | `packages/shared/dist` | `paths` in `packages/trpc/tsconfig.json` |
| `packages/trpc/dist` | `packages/trpc/node_modules/@my-project/shared` (injected copy) | `injectWorkspacePackages` |
| server tests (vitest) | `packages/shared/dist`; trpc `dist` in the same process loads the injected copy | `paths` in `apps/server/tsconfig.json` (`vite-tsconfig-paths`) |
| client tests (vitest) | `packages/shared/dist` | `paths` in `apps/client/tsconfig.json` (`vite-tsconfig-paths`) |
| client dev server and build (Vite) | `packages/shared/src` | `resolve.alias` in `apps/client/vite.config.ts` |
| production server | bundled into `apps/server/dist/index.js`; the external trpc loads the injected copy | `allowList` in `apps/server/esbuild.config.js` |

- A server test that acts on the copy trpc uses imports the injected copy by path, as `apps/server/src/config/openapi.document.test.ts` does.
- A TypeScript script runs with `node --import tsx <file>`. The `tsx` CLI opens an IPC socket, which the agent sandbox blocks.

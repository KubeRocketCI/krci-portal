---
name: k8s-resources
description: "Kubernetes resources in the portal: add a kind or CRD, watch, create, update or delete it, and gate an action on Kubernetes permissions. Load for the data and the rights behind a page; its table is data-tables, its form is forms."
---

# Kubernetes resources

## Add a kind

1. Shared definition: copy `packages/shared/src/models/k8s/groups/Capsule/Tenant/`. The exemplar is cluster-scoped: a namespaced kind drops that flag. Done: the config matches the CRD.
2. Export it up to the package root, then build (`CLAUDE.md`). Done: the client resolves the import.
3. Client hooks, when a page outside the K8s explorer reads the kind: copy `apps/client/src/k8s/api/groups/Capsule/Tenant/hooks/index.ts`. Done: the page reads the kind through them.
4. K8s explorer: add a descriptor to `apps/client/src/modules/k8s/registry/index.ts`, not a page, a table or a route. Exemplar: `apps/client/src/modules/k8s/registry/descriptors/gateways.ts`. A CRD without a descriptor already shows under Custom Resources. Done: the kind shows in the sidebar.

- A CRD of an optional add-on sets `mayBeAbsent`. A cluster that does not serve it then gives an empty list with no error: show that case from the availability in the watch result.
- Shared labels and constants go under the kind they apply to, not the kind they name: the TaskRun label on a Pod is a Pod constant.

## Read

- Without a namespace argument, a list hook reads the default namespace only. A page over the allowed namespaces uses the multi-namespace list hook of the kind; add it when the kind has none.
- A missing or deleted item is a query error, not empty data: test it with `isK8sNotFoundError`.

## Write

- Update replaces the whole object. `structuredClone` the watched object, mutate the clone (no functional filter), send all of it. A fresh draft drops fields.
- Parse the form input only, never the edited object: a live object can diverge from its schema, and parsing strips unknown fields.
- `k8sOperation.patch` passed to the CRUD mutation hook sends nothing and shows a success toast. Use update.
- Build a KubeRocketCI or Tekton manifest with a draft creator in shared, not in a component: server routes use the creators too.
- Default toasts print the Kubernetes kind. For the GLOSSARY term, pass own messages to the CRUD mutation hook; the basic CRUD hook takes none.
- Save integration settings that span several resources in one server procedure, not in chained client writes: `packages/trpc/src/routers/k8s/procedures/composite/`.

## Delete

Do not copy the delete rules of an operator webhook into the client. Pass a check with `useValidateDelete` (a dry-run delete) to the shared delete dialog. A refusal is a returned answer, not a thrown error.

## Permissions

- Gate every mutating action with the permission hook of the kind. A denied action stays visible and disabled, with the reason. For a button: `ButtonWithPermission`.
- The check runs against the default namespace, not the namespace of the object. An enabled action can still fail in another namespace: keep the error visible.
- A platform resource can carry the edit-protection label, which blocks update or delete whatever the permission: check `getResourceProtection` too.
- An integration resource with owner references is managed elsewhere: disable edit and delete, with the reason.

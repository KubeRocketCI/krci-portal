---
name: data-tables
description: "Tables and lists in the UI: columns, cells, sorting, pagination, row selection, and the filters or search above them, client-side or server-side. Load to build or change a list view."
---

# Data tables

- A table of a kind in the K8s explorer: `k8s-resources` skill.
- Before you set a column, sort, pagination or width, read the doc comments of `apps/client/src/core/components/Table/types.ts`.
- Any filter or search above a list: read [references/filters.md](references/filters.md) first.

Exemplars:

- Client table: `apps/client/src/modules/agent-substrate/pages/actors/list/components/ActorList/index.tsx`
- Server-paged table: `apps/client/src/modules/administration/pages/audit-events/page.tsx`
- Row selection: `apps/client/src/modules/k8s/components/ResourceTable/index.tsx`

## Rules

- The API pages the data: use server mode. A column head then sorts the visible page only, and the table emits no sort event. Order the full set in the API request.
- Link cell: `CellLink` or `CellExternalLink`. Other text: return a string, or use `TextWithTooltip`. Text in any other element clips with no tooltip.
- The table `id` and the column ids are the keys of the saved user settings. Keep them stable after release, and the table `id` unique. A new table `id` goes into `apps/client/src/k8s/constants/tables.ts`.
- Client pagination lives in the URL. Two client tables on one route share the page number: show the pager on one of them only.
- An expandable table ignores the row click handler.
- `blockerError` replaces the rows. `errors` shows a banner above them. Partial data takes `errors`.

---
name: pages-routing
description: "Portal pages: add, move or rename a route, its sidebar entry and icon, URL search params, tabs in the URL, and pages only administrators can open. Load when a URL or the navigation changes."
---

# Pages and routing

## Add a page

A new kind in the K8s explorer: `k8s-resources`.

1. Copy the route files of `apps/client/src/modules/platform/security/pages/vulnerabilities/`. Register the route by hand in `apps/client/src/core/router/index.ts`. Done: `tsc` accepts the route id in the lazy route file.
2. Add the sidebar entry. Each mode has its own navigation config. KRCI mode: `apps/client/src/core/components/sidebar/navigationConfig.ts`. Kubernetes and Factory modes: in their module. Done: the entry opens the page.
3. For a KRCI or Factory entry, add its icon to both maps of `apps/client/src/core/constants/page-icons.ts`. Pinned items read them, and a page that is missing there gets a generic icon. Done: the test next to the navigation config passes.
4. Do step 3 also for a detail page with a pin button. No test reports a missing one. Done: the pinned page shows its icon.

## URL

- Each search param is optional, with a fallback in the schema: without it, a bad value opens the error page. Many routes have no fallback. Do not copy them.
- The router parses values as JSON, so a name like `123` arrives as a number: use `k8sNameSearchParam` for a resource name.
- The tab is a validated search param. A tab change keeps the other params.
- A pin stores the path and the icon key of a page. Keep both when you rename or rebuild the page. When the path must change, the old route redirects.

## Administrator page

- Put the route under `adminLayoutRoute`: it holds the guard. Exemplar: `apps/client/src/modules/administration/pages/audit-events/route.ts`.
- The guard and the hidden menu entry run in the browser only. The data needs a role-gated procedure (`CLAUDE.md`).

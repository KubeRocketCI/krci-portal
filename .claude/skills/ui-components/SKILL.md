---
name: ui-components
description: "React components that are not a table or a form: where a component lives, dialogs, tabs, colour tokens, lazy loading, guided tours. Load to build, move or restyle one. Adding a page or a menu entry: pages-routing."
---

# UI components

## Placement

- Used by one page: in that page. By one feature: in its module. No domain knowledge: in core.
- A module can import from another module. Reuse alone does not move a component to core.
- Core and the K8s layer import only routes, navigation and tours from modules.
- Search `apps/client/src/core/components/` before you write a shared component.

## Colour

- Status and severity colours are tokens in `apps/client/src/tailwind.css`. Before you draw a severity, read the rules in its severity comment.
- `apps/client/src/core/utils/severity.ts` is the severity of a notice (success, error, warning, info), not of a security finding.

## Dialogs and lazy loading

- Open a dialog with `useDialogOpener`. The component name is the provider key: one open instance per dialog component.
- A dialog or tab with a heavy library (terminal, graph, charts) loads it on first use: `createLazyDialog` for a dialog, `lazyPreloadable` for a tab.
- In a lazy tab, the Suspense boundary is inside the tab and the `data-tour` element is outside the boundary.

## Tabs

- Detail tabs use the shared `Tabs` (`apps/client/src/core/providers/Tabs/`) or the tabs of the page header. Both behave as follows.
- A visited tab stays mounted in a hidden `<Activity>`: state stays, effects are cleaned up and run again on show.
- A child that disposes a resource in effect cleanup and does not rebuild it is broken after the return. Key it with `useRemountKey`; it loses its state. For a live session (pod shell, log stream), mark the tab `persistent` instead.
- `<Activity>` does not hide a portal. A new portal (menu, popover) wraps its content as `apps/client/src/core/components/ui/activity-hidden/index.tsx` describes.

## Guided tours

- Add or change a tour: read [references/tours.md](references/tours.md) first.
- Before you change a `data-tour` value or the tabs of a page, search the tours under `apps/client/src/`: step targets and step texts name them. A missing target gives a console warning only.

## Done

Loading, error, empty and success states were seen, and the keyboard reaches every action.

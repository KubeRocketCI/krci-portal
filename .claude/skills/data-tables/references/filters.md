# Filters

## Choose

- The client holds the full list: client filtering. Exemplar: `apps/client/src/modules/k8s/pages/pods/list/components/PodFilter/`
- The API pages or searches: server filtering. Pass an empty matcher map; the query takes the debounced form values. Exemplar: `apps/client/src/modules/platform/security/components/defectdojo/FindingFilter/`

## Controls

- The table header slot is a 12-column grid. Give each control a column span.
- Show the namespace control only with more than one allowed namespace.

## Matchers

- Take matchers from `apps/client/src/core/providers/Filter/matchFunctions.ts`. Write one only when none fits.
- The built-in matchers for one choice treat "all" as no filter. When users choose the option names, "all" can be a real name: use a sentinel value and an own matcher.

## Provider traps

- A matcher that changes after mount has no effect until a filter value changes. When defaults or matchers depend on loaded data, mount the provider after the data arrives and remount it with a key when they change.
- Give each field a default of its value type, never `undefined` or `null`: the provider reads a URL value in the type of the default, or drops it.
- A list default is `[]`: a non-empty list always counts as changed.
- A field name is a URL param. `page`, `rowsPerPage`, `tab` and `view` are taken.
- `applyValues` returns every omitted key to its default. To keep the current values, spread them.
- A filter write keeps the page number, which can then be out of range. List the page param in `resetKeys`.

## Done

Reload, Back and a shared link give the same list.

# Guided tours

## Define

- Copy `apps/client/src/modules/platform/codebases/tours.tsx`. Register it by spreading into `apps/client/src/modules/tours/config.tsx`.
- The `id` is the storage key, not the config key: a changed `id` resets the completion of every user.

## Steps

- On a page with tabs, every step has a prerequisite, also a step on the first tab: Back and Next navigate only when the target step has one.
- A prerequisite sets the tab and clears the search params of a sub-mode.
- The target exists in every render state: loading, empty and error too. When it cannot, the page passes a second tour for that case.
- The tour does not scroll to a target: one below the fold stays out of view. The user cannot click the target.

## Start

- The page header starts a tour through `PageGuideButton`, which takes the config key.
- To start on first use of a feature, call `useAutoTour`. The `feature` trigger and the version fields are read nowhere.
- A tour that `useAutoTour` starts is show-once. Otherwise it starts again each time it closes.
- A `popup`, and a tour with one step, has no visible button: it closes on Escape or an outside click.

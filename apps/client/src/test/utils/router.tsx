import type { ReactNode } from "react";
import { render, type RenderResult } from "@testing-library/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";

/** A memory router at `initialUrl` with one root route that renders `component` at every path. */
export const createTestRouter = (component: () => ReactNode, initialUrl = "/") =>
  createRouter({
    routeTree: createRootRoute({ component }),
    history: createMemoryHistory({ initialEntries: [initialUrl] }),
    defaultPreload: false,
  });

/**
 * A memory router at `initialUrl` with the page as a child route of the root at `path`, which validates the search of
 * the URL as the route of the page does. The router scrolls after a navigation to a route below the root only.
 */
export const createTestPageRouter = ({
  component,
  validateSearch,
  path = "/",
  initialUrl = "/",
  scrollRestoration,
}: {
  component: () => ReactNode;
  validateSearch?: (search: Record<string, unknown>) => Record<string, unknown>;
  /** The path of the page's own route, so that its links to that path stay on the page. */
  path?: string;
  initialUrl?: string;
  scrollRestoration?: boolean;
}) => {
  const rootRoute = createRootRoute({ component: Outlet });
  const pageRoute = createRoute({ getParentRoute: () => rootRoute, path, validateSearch, component });
  return createRouter({
    routeTree: rootRoute.addChildren([pageRoute]),
    history: createMemoryHistory({ initialEntries: [initialUrl] }),
    scrollRestoration,
    defaultPreload: false,
  });
};

/**
 * Renders `content` inside a real router; `createLink` components read the router at render time.
 * The initial match resolves on a microtask: query with `find*`, not `get*`.
 */
export const renderWithRouter = (content: ReactNode): RenderResult =>
  render(<RouterProvider router={createTestRouter(() => content)} />);

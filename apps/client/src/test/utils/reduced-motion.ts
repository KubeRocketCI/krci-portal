import { vi } from "vitest";
import { REDUCED_MOTION_QUERY } from "@/core/hooks/use-reduced-motion";

/**
 * Answers the reduced-motion media query with `matches`, every other query with `false`. It replaces the
 * implementation of the setup's `window.matchMedia` mock until the next call: set it in `beforeEach`.
 */
export const setReducedMotion = (matches: boolean) => {
  vi.mocked(window.matchMedia).mockImplementation(
    (query: string) =>
      ({
        matches: matches && query === REDUCED_MOTION_QUERY,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }) as unknown as MediaQueryList
  );
};

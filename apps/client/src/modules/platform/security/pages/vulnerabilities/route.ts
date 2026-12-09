import { routeSecurity } from "@/core/router/routes";
import { DEFECTDOJO_LEVELS, FINDING_SEARCH_MAX_LENGTH, imageScannerSchema } from "@my-project/shared";
import { createRoute } from "@tanstack/react-router";
import { z } from "zod";
import {
  pageSearchParam,
  platformListSearchParams,
} from "@/modules/platform/security/components/defectdojo/searchParams";

/** "trivy/vulnerabilities": pinned items and links store this path. */
export const PATH_VULNERABILITIES = "trivy/vulnerabilities" as const;
export const PATH_VULNERABILITIES_FULL = "/c/$clusterName/security/trivy/vulnerabilities" as const;
export const ROUTE_ID_VULNERABILITIES = "/_layout/c/$clusterName/security/trivy/vulnerabilities" as const;

export const vulnerabilitiesSearchSchema = z
  .object({
    level: z.enum(DEFECTDOJO_LEVELS).optional().catch(undefined),
    ...platformListSearchParams,
    scanner: imageScannerSchema.optional().catch(undefined),
    // Not trimmed here: a trailing space the user types must stay in the box. The request trims it.
    // A link holds text, a number or a boolean; a null, a list or an object is no search.
    search: z
      .union([z.string(), z.number(), z.boolean()])
      .transform(String)
      .pipe(z.string().max(FINDING_SEARCH_MAX_LENGTH))
      .optional()
      .catch(undefined),
    page: pageSearchParam,
  })
  // Only an Image list has two scans to narrow it to: another level reads none, as the filter form would empty it.
  .transform((search) => (search.level === "image" ? search : { ...search, scanner: undefined }));

export type Search = z.infer<typeof vulnerabilitiesSearchSchema>;

export const routeVulnerabilities = createRoute({
  getParentRoute: () => routeSecurity,
  path: PATH_VULNERABILITIES,
  validateSearch: (search: Record<string, unknown>): Search => vulnerabilitiesSearchSchema.parse(search),
  head: () => ({
    meta: [{ title: "Vulnerabilities | KRCI" }],
  }),
}).lazy(() => import("./route.lazy").then((res) => res.default));

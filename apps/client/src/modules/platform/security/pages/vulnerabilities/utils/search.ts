import { isRuntimeFindingState, type VulnerabilitiesRequest } from "@my-project/shared";
import { toPageRequest } from "@/modules/platform/security/components/defectdojo/searchParams";
import type { FindingFilterValues } from "@/modules/platform/security/components/defectdojo/FindingFilter/types";
import {
  requestPlace,
  requestSeverity,
  searchText,
} from "@/modules/platform/security/components/defectdojo/FindingFilter/utils";
import type { Search } from "../route";

/** The keys of the URL that are not filters: the page of the list and its size. */
export type PageSearch = Pick<Search, "page" | "rowsPerPage">;

/** The request of the list: the filter values of the bar and the page keys of the URL. */
export function valuesToInput(
  values: FindingFilterValues,
  { page, rowsPerPage }: PageSearch,
  namespace: string
): VulnerabilitiesRequest {
  const common = {
    namespace,
    severity: requestSeverity(values),
    search: searchText(values.search),
    ...toPageRequest(page, rowsPerPage),
  };

  if (values.level === "runtime") {
    return {
      level: "runtime",
      ...requestPlace(values),
      // Runtime has no Mitigated state: it reads as Active.
      state: isRuntimeFindingState(values.state) ? values.state : "active",
      ...common,
    };
  }

  const project = { codebase: values.codebase || undefined, state: values.state, ...common };
  return values.level === "image"
    ? { level: "image", scanner: values.scanner || undefined, ...project }
    : { level: "code", ...project };
}

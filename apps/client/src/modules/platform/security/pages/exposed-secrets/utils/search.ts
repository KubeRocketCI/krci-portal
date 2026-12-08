import { isRuntimeFindingState, type ExposedSecretsRequest } from "@my-project/shared";
import { toPageRequest } from "@/modules/platform/security/components/defectdojo/searchParams";
import type { SecretFilterValues } from "@/modules/platform/security/components/defectdojo/FindingFilter/types";
import { requestPlace, requestSeverity } from "@/modules/platform/security/components/defectdojo/FindingFilter/utils";
import type { Search } from "../route";

/** The keys of the URL that are not filters: a page for each list, and the size of both. */
export type PageSearch = Pick<Search, "codePage" | "runtimePage" | "rowsPerPage">;

type CodeRequest = Extract<ExposedSecretsRequest, { level: "code" }>;
type RuntimeRequest = Extract<ExposedSecretsRequest, { level: "runtime" }>;

/** The requests of both lists. Runtime has no Mitigated state, so under Mitigated it sends none (`null`). */
export function valuesToInputs(
  values: SecretFilterValues,
  { codePage, runtimePage, rowsPerPage }: PageSearch,
  namespace: string
): { code: CodeRequest; runtime: RuntimeRequest | null } {
  const common = { namespace, severity: requestSeverity(values) };

  return {
    code: {
      level: "code",
      codebase: values.codebase || undefined,
      state: values.state,
      ...common,
      ...toPageRequest(codePage, rowsPerPage),
    },
    runtime: isRuntimeFindingState(values.state)
      ? {
          level: "runtime",
          ...requestPlace(values),
          state: values.state,
          ...common,
          ...toPageRequest(runtimePage, rowsPerPage),
        }
      : null,
  };
}

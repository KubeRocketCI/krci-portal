import type { DefectDojoFindingState, DefectDojoSeverity } from "@my-project/shared";
import {
  namespaceExposedSecretsTarget,
  namespaceVulnerabilitiesTarget,
} from "@/modules/platform/security/components/defectdojo/ListLinks/targets";
import { exposedSecretsLinkLabel, vulnerabilitiesLinkLabel } from "./copy";
import type { NamespaceEntry } from "./model";

/** Where the links of the overview open, and the state the lists open with. */
export interface LinkContext {
  clusterName: string;
  namespace: string;
  /** `undefined` for Active, the lists' own default. */
  state: DefectDojoFindingState | undefined;
}

/** Where the chips of a namespace lead: its vulnerabilities of one severity, and its exposed secrets. */
export function namespaceTargets({ row, name }: NamespaceEntry, links: LinkContext) {
  const options = (severity?: DefectDojoSeverity) => ({
    clusterName: links.clusterName,
    place: row,
    filters: { severity, state: links.state },
  });
  return {
    vulnerabilities: (severity: DefectDojoSeverity) =>
      namespaceVulnerabilitiesTarget({ ...options(severity), linkLabel: vulnerabilitiesLinkLabel(name) }),
    secrets: () => namespaceExposedSecretsTarget({ ...options(), linkLabel: exposedSecretsLinkLabel(name) }),
  };
}

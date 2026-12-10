import type { DefectDojoSeverity, NamespacePlace } from "@my-project/shared";
import {
  namespaceExposedSecretsTarget,
  namespaceVulnerabilitiesTarget,
} from "@/modules/platform/security/components/defectdojo/ListLinks/targets";
import type { ChipLinkTarget } from "@/modules/platform/security/components/shared/chipLink";
import { ENVIRONMENT_SUBJECT } from "@/modules/platform/security/components/defectdojo/copy";

export interface FigureLinks {
  /** The list as a whole: the title of the figure. */
  all: ChipLinkTarget;
  /** The list at one severity: the block of that severity. */
  bySeverity: (severity: DefectDojoSeverity) => ChipLinkTarget;
}

export interface EnvironmentLinks {
  vulnerabilities: FigureLinks;
  secrets: FigureLinks;
}

interface ListPlace {
  clusterName: string;
  place: NamespacePlace;
}

function figureLinks(target: typeof namespaceVulnerabilitiesTarget, noun: string, list: ListPlace): FigureLinks {
  return {
    all: target({ ...list, linkLabel: `all severities in ${ENVIRONMENT_SUBJECT}` }),
    bySeverity: (severity) =>
      target({ ...list, filters: { severity }, linkLabel: `${noun} in ${ENVIRONMENT_SUBJECT}` }),
  };
}

/**
 * Where the titles and the blocks of the two bars lead. The cluster and the namespace come from `place`, the answer's
 * own: the namespace of an Environment is not always named after its Deployment and its own name.
 */
export function environmentLinks(list: ListPlace): EnvironmentLinks {
  return {
    vulnerabilities: figureLinks(namespaceVulnerabilitiesTarget, "vulnerabilities", list),
    secrets: figureLinks(namespaceExposedSecretsTarget, "exposed secrets", list),
  };
}

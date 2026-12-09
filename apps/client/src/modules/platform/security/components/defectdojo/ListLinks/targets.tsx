import type { NamespacePlace, StageRef } from "@my-project/shared";
import { Link } from "@tanstack/react-router";
import { PATH_PROJECT_DETAILS_FULL } from "@/modules/platform/codebases/pages/details/route";
import { PATH_EXPOSED_SECRETS_FULL } from "@/modules/platform/security/pages/exposed-secrets/route";
import { PATH_VULNERABILITIES_FULL } from "@/modules/platform/security/pages/vulnerabilities/route";
import type { ChipLinkTarget } from "../../shared/chipLink";
import {
  namespaceListSearch,
  namespaceVulnerabilitiesSearch,
  projectFindingsSearch,
  type NamespaceListFilters,
} from "../searchParams";

export interface NamespaceTargetOptions {
  /** The portal cluster the list opens in. */
  clusterName: string;
  /** The cluster and namespace of the containers, from the findings answer: never built from a Stage's name. */
  place: NamespacePlace;
  filters?: NamespaceListFilters;
  /** What the link opens, the end of its name: "vulnerabilities in this Environment". */
  linkLabel?: string;
}

/** The Vulnerabilities list of one namespace at the Runtime level, with the severity and state of `filters`. */
export function namespaceVulnerabilitiesTarget({
  clusterName,
  place,
  filters,
  linkLabel,
}: NamespaceTargetOptions): ChipLinkTarget {
  return {
    linkLabel,
    render: (anchor) => (
      <Link
        to={PATH_VULNERABILITIES_FULL}
        params={{ clusterName }}
        search={namespaceVulnerabilitiesSearch(place, filters)}
        {...anchor}
      />
    ),
  };
}

/** The Exposed Secrets list of one namespace, with the severity and state of `filters`. */
export function namespaceExposedSecretsTarget({
  clusterName,
  place,
  filters,
  linkLabel,
}: NamespaceTargetOptions): ChipLinkTarget {
  return {
    linkLabel,
    render: (anchor) => (
      <Link
        to={PATH_EXPOSED_SECRETS_FULL}
        params={{ clusterName }}
        search={namespaceListSearch(place, filters)}
        {...anchor}
      />
    ),
  };
}

export interface ProjectFindingsTargetOptions {
  /** The portal cluster and the namespace of the project's Codebase. */
  clusterName: string;
  namespace: string;
  project: string;
  environment?: StageRef | null;
  /** What the link opens, the end of its name: "security findings of test-go-app in demo / dev". */
  linkLabel?: string;
}

/** The project's "Security Findings" tab, on `environment` where one is given. */
export function projectFindingsTarget({
  clusterName,
  namespace,
  project,
  environment,
  linkLabel,
}: ProjectFindingsTargetOptions): ChipLinkTarget {
  return {
    linkLabel,
    render: (anchor) => (
      <Link
        to={PATH_PROJECT_DETAILS_FULL}
        params={{ clusterName, namespace, name: project }}
        search={projectFindingsSearch(environment)}
        {...anchor}
      />
    ),
  };
}

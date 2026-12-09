import type { DefectDojoLevel, NamespacePlace } from "@my-project/shared";
import { KeyRound, ShieldAlert } from "lucide-react";
import { CellLink } from "@/core/components/Table/components/CellLink";
import {
  PATH_EXPOSED_SECRETS_FULL,
  type Search as ExposedSecretsSearch,
} from "@/modules/platform/security/pages/exposed-secrets/route";
import {
  PATH_VULNERABILITIES_FULL,
  type Search as VulnerabilitiesSearch,
} from "@/modules/platform/security/pages/vulnerabilities/route";
import { namespaceListSearch, namespaceVulnerabilitiesSearch, type NamespaceListFilters } from "../searchParams";
import { labelledLinkProps, placeLabel } from "../utils";

export interface ListLinkProps<Search> {
  clusterName: string;
  search: Search;
  /** Names what the list shows: "Vulnerabilities of in-cluster / demo-dev". */
  label: string;
  /** Without it the link is an icon. */
  text?: string;
}

export function VulnerabilitiesLink({ clusterName, search, label, text }: ListLinkProps<VulnerabilitiesSearch>) {
  return (
    <CellLink
      to={PATH_VULNERABILITIES_FULL}
      params={{ clusterName }}
      search={search}
      icon={ShieldAlert}
      {...labelledLinkProps(label, text)}
    />
  );
}

/** The levels that have a vulnerability list: Code findings are secrets, which have their own. */
export type VulnerabilityLevel = Exclude<DefectDojoLevel, "code">;

export interface VulnerabilityIdLinkProps {
  clusterName: string;
  /** The level of the list the id opens: where the finding was read. */
  level: VulnerabilityLevel;
  id: string;
}

/**
 * The id of a vulnerability as the link to the list of that level, which opens as if the owner had chosen the level
 * and typed the id in Search. The link carries those two values and nothing else.
 */
export function VulnerabilityIdLink({ clusterName, level, id }: VulnerabilityIdLinkProps) {
  return (
    <CellLink
      to={PATH_VULNERABILITIES_FULL}
      params={{ clusterName }}
      search={{ level, search: id }}
      text={id}
      wrap
      className="w-auto"
    />
  );
}

export function ExposedSecretsLink({ clusterName, search, label, text }: ListLinkProps<ExposedSecretsSearch>) {
  return (
    <CellLink
      to={PATH_EXPOSED_SECRETS_FULL}
      params={{ clusterName }}
      search={search}
      icon={KeyRound}
      {...labelledLinkProps(label, text)}
    />
  );
}

export interface NamespaceListLinkProps {
  place: NamespacePlace;
  clusterName: string;
  filters?: NamespaceListFilters;
  /** Without it the link is an icon. */
  text?: string;
}

export function NamespaceVulnerabilitiesLink({ place, clusterName, filters, text }: NamespaceListLinkProps) {
  return (
    <VulnerabilitiesLink
      clusterName={clusterName}
      search={namespaceVulnerabilitiesSearch(place, filters)}
      label={`Vulnerabilities of ${placeLabel(place)}`}
      text={text}
    />
  );
}

export function NamespaceExposedSecretsLink({ place, clusterName, filters, text }: NamespaceListLinkProps) {
  return (
    <ExposedSecretsLink
      clusterName={clusterName}
      search={namespaceListSearch(place, filters)}
      label={`Exposed secrets of ${placeLabel(place)}`}
      text={text}
    />
  );
}

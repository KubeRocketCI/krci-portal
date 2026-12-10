import type { DefectDojoLevel } from "@my-project/shared";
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
import { labelledLinkProps } from "../utils";
import { cn } from "@/core/utils/classname";
import { chipLinkName } from "../../shared/chipLink";
import { LEVEL_META } from "../constants";
import { vulnerabilityIdSearch } from "../searchParams";

export interface ListLinkProps<Search> {
  clusterName: string;
  search: Search;
  /** Names what the list shows: "Vulnerabilities of in-cluster / demo-dev". */
  label: string;
  /** Without it the link is an icon. */
  text?: string;
}

export type VulnerabilityLevel = Exclude<DefectDojoLevel, "code">;

export interface VulnerabilityIdLinkProps {
  clusterName: string;
  /** The level of the list the id opens: where the finding was read. */
  level: VulnerabilityLevel;
  id: string;
  /** No underline on hover, for a list in a card: the colour, the pointer and the focus ring mark the link. */
  plain?: boolean;
}

/**
 * The id of a vulnerability as the link to the list of that level (`vulnerabilityIdSearch`). Its name is the id, then
 * the list it opens.
 */
export function VulnerabilityIdLink({ clusterName, level, id, plain = false }: VulnerabilityIdLinkProps) {
  return (
    <CellLink
      to={PATH_VULNERABILITIES_FULL}
      params={{ clusterName }}
      search={vulnerabilityIdSearch(level, id.trim())}
      text={id}
      aria-label={chipLinkName({
        visible: id,
        linkLabel: `Vulnerabilities list at the ${LEVEL_META[level].label} level`,
      })}
      wrap
      className={cn("w-auto", plain && "hover:no-underline")}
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

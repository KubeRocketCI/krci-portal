import type { OverviewNamespace } from "@my-project/shared";
import { CellLink } from "@/core/components/Table/components/CellLink";
import { Badge } from "@/core/components/ui/badge";
import { EnvironmentLink } from "@/modules/platform/security/components/defectdojo/FoundIn";
import { namespaceVulnerabilitiesSearch } from "@/modules/platform/security/components/defectdojo/searchParams";
import { PATH_VULNERABILITIES_FULL } from "@/modules/platform/security/pages/vulnerabilities/route";
import { NO_ENVIRONMENT } from "../../utils/copy";
import type { LinkContext } from "../../utils/links";
import type { NamespaceEntry } from "../../utils/model";
import { NoValue } from "../Note";

interface RowProps {
  row: OverviewNamespace;
  links: LinkContext;
}

export function NamespaceKind({ row, links }: RowProps) {
  if (row.environment) {
    return (
      <EnvironmentLink clusterName={links.clusterName} namespace={links.namespace} environment={row.environment} />
    );
  }
  return row.managed ? <Badge variant="info">Managed</Badge> : <NoValue />;
}

export function NamespaceWhere({ row, links }: RowProps) {
  return row.environment || row.managed ? (
    <NamespaceKind row={row} links={links} />
  ) : (
    <span className="text-muted-foreground text-xs">{NO_ENVIRONMENT}</span>
  );
}

export function NamespaceNameLink({ entry, links }: { entry: NamespaceEntry; links: LinkContext }) {
  if (entry.row.product === null) {
    return <span className="text-sm font-medium break-all">{entry.name}</span>;
  }
  return (
    <CellLink
      to={PATH_VULNERABILITIES_FULL}
      params={{ clusterName: links.clusterName }}
      search={namespaceVulnerabilitiesSearch(entry.row, { state: links.state })}
      text={entry.name}
      className="w-auto"
    />
  );
}

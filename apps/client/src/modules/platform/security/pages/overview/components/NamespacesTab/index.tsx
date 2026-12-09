import { DEFECTDOJO_SEVERITIES, isOwnNamespace, totalOf, type DefectDojoSeverity } from "@my-project/shared";
import { Card } from "@/core/components/ui/card";
import { TableBodyUI, TableCellUI, TableHeadUI, TableHeaderUI, TableRowUI, TableUI } from "@/core/components/ui/table";
import { cn } from "@/core/utils/classname";
import { CELL_CLASS, HEAD_CLASS } from "@/modules/platform/security/components/defectdojo/constants";
import { levelCaption } from "@/modules/platform/security/components/defectdojo/copy";
import { DefectDojoLink } from "@/modules/platform/security/components/defectdojo/DefectDojoLink";
import { SecretsChip } from "@/modules/platform/security/components/defectdojo/SecretsChip";
import { StatusChip } from "@/modules/platform/security/components/defectdojo/StateBlocks";
import { formatScanTime } from "@/modules/platform/security/components/defectdojo/utils";
import { CHIP_TOOLTIP_DELAY_MS } from "@/modules/platform/security/components/shared/chip";
import { SeverityBar } from "@/modules/platform/security/components/shared/SeverityBar";
import { SeverityCountBadge } from "@/modules/platform/security/components/shared/SeverityCountBadge";
import { noMatchText } from "../../utils/copy";
import { namespaceTargets, type LinkContext } from "../../utils/links";
import { scannedSecrets, type NamespaceEntry } from "../../utils/model";
import { NamespaceKind, NamespaceNameLink } from "../NamespaceParts";
import { MutedZero, Note, NoValue } from "../Note";

/** A narrow column: its head wraps, and its cell keeps the room of its chip. */
const NARROW_HEAD = "px-1 whitespace-normal";
const NARROW_CELL = "px-1 py-2 align-middle text-center";

/** A severity column holds its head word and a chip of four digits: Critical and Medium have the longest words. */
const SEVERITY_WIDTH: Record<DefectDojoSeverity, string> = {
  Critical: "w-[5.9%]",
  High: "w-[4.6%]",
  Medium: "w-[6.6%]",
  Low: "w-[4.6%]",
  Info: "w-[4.6%]",
};

/**
 * The columns as shares of the table, so that they keep their proportions at any width. From a 1146 px window, the
 * narrowest the page is laid out for, every head word fits its cell, Environment holds "demo / shadow" with its icon,
 * and Last upload takes two lines.
 */
const COLUMNS = [
  { label: "Namespace", className: "w-[27%]" },
  { label: "Environment", className: "w-[18%]" },
  { label: "Split", className: cn("w-[4%]", NARROW_HEAD) },
  ...DEFECTDOJO_SEVERITIES.map((severity) => ({
    label: severity,
    className: cn(SEVERITY_WIDTH[severity], "text-center", NARROW_HEAD),
  })),
  { label: "Exposed secrets", className: cn("w-[6.8%] text-center", NARROW_HEAD) },
  { label: "Last upload", className: "w-[11.8%] whitespace-normal" },
  { label: "DefectDojo", className: "w-12", hidden: true },
] as const;

/** The state of a namespace with nothing to count: no namespace product or runtime test, Not running, or Clean. */
function NamespaceState({ entry }: { entry: NamespaceEntry }) {
  const { state } = entry.verdict;
  return state === "noScanData" || state === "notRunning" || state === "clean" ? (
    <StatusChip state={state} size="sm" />
  ) : null;
}

/** A product with no runtime test has counts of nothing scanned: none are shown, as its verdict says. */
const countedProduct = (entry: NamespaceEntry) => (entry.verdict.state === "noScanData" ? null : entry.row.product);

function SeverityCells({ entry, links }: { entry: NamespaceEntry; links: LinkContext }) {
  const product = countedProduct(entry);
  const targets = namespaceTargets(entry, links);
  return DEFECTDOJO_SEVERITIES.map((severity) => {
    const count = product ? product.vulnerabilities[severity] : null;
    return (
      <TableCellUI key={severity} className={NARROW_CELL}>
        <SeverityCountBadge
          severity={severity}
          count={count}
          expanded={count ? `${severity} ${count}` : undefined}
          link={targets.vulnerabilities(severity)}
          className="px-1"
        />
      </TableCellUI>
    );
  });
}

function SecretsCell({ entry, links }: { entry: NamespaceEntry; links: LinkContext }) {
  const secrets = scannedSecrets(entry.row);
  if (!secrets) {
    return <NoValue />;
  }
  return totalOf(secrets) === 0 ? (
    <MutedZero />
  ) : (
    <SecretsChip
      secrets={secrets}
      truncated={entry.verdict.secrets?.truncated}
      display="compact"
      delayDuration={CHIP_TOOLTIP_DELAY_MS.row}
      link={namespaceTargets(entry, links).secrets()}
    />
  );
}

function NamespaceRow({ entry, links }: { entry: NamespaceEntry; links: LinkContext }) {
  const { row } = entry;
  const { product } = row;
  const counted = countedProduct(entry);

  return (
    <TableRowUI data-testid={`namespace-row-${row.cluster}-${row.namespace}`}>
      <TableCellUI className={cn(CELL_CLASS, "text-sm font-medium break-all")}>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <NamespaceNameLink entry={entry} links={links} />
          <NamespaceState entry={entry} />
        </span>
      </TableCellUI>
      <TableCellUI className={CELL_CLASS}>
        <NamespaceKind row={row} links={links} />
      </TableCellUI>
      <TableCellUI className="px-1 py-2 align-middle">
        {counted && (
          <SeverityBar
            counts={counted.vulnerabilities}
            form="dense"
            caption={levelCaption("runtime", entry.name)}
            tooltip={false}
          />
        )}
      </TableCellUI>
      <SeverityCells entry={entry} links={links} />
      <TableCellUI className={NARROW_CELL}>
        <SecretsCell entry={entry} links={links} />
      </TableCellUI>
      <TableCellUI className={cn(CELL_CLASS, "text-muted-foreground text-xs")}>
        {formatScanTime(product?.lastUpload ?? null)}
      </TableCellUI>
      <TableCellUI className={CELL_CLASS}>
        {product && <DefectDojoLink href={product.url} label={`DefectDojo: ${entry.name}`} />}
      </TableCellUI>
    </TableRowUI>
  );
}

function NamespaceGroup({ title, entries, links }: { title: string; entries: NamespaceEntry[]; links: LinkContext }) {
  if (entries.length === 0) {
    return null;
  }
  return (
    <>
      <TableRowUI className="bg-input/40 hover:bg-input/40">
        <TableHeadUI scope="rowgroup" colSpan={COLUMNS.length} className="px-3 py-2 text-xs font-semibold">
          {title} ({entries.length})
        </TableHeadUI>
      </TableRowUI>
      {entries.map((entry) => (
        <NamespaceRow key={`${entry.row.cluster}/${entry.row.namespace}`} entry={entry} links={links} />
      ))}
    </>
  );
}

function ClusterTable({ cluster, entries, links }: { cluster: string; entries: NamespaceEntry[]; links: LinkContext }) {
  return (
    <Card className="p-0" data-testid={`cluster-${cluster}`}>
      <TableUI aria-label={`Namespaces of cluster ${cluster}`} className="min-w-[50rem]">
        <TableHeaderUI>
          <TableRowUI>
            {COLUMNS.map((column) => (
              <TableHeadUI key={column.label} scope="col" className={cn(HEAD_CLASS, column.className)}>
                {"hidden" in column ? <span className="sr-only">{column.label}</span> : column.label}
              </TableHeadUI>
            ))}
          </TableRowUI>
        </TableHeaderUI>
        <TableBodyUI>
          <NamespaceGroup
            title="Environments and managed namespaces"
            entries={entries.filter((entry) => isOwnNamespace(entry.row))}
            links={links}
          />
          <NamespaceGroup
            title="Other namespaces"
            entries={entries.filter((entry) => !isOwnNamespace(entry.row))}
            links={links}
          />
        </TableBodyUI>
      </TableUI>
    </Card>
  );
}

export interface NamespacesTabProps {
  /** The namespaces in view, in the order of the tab. */
  entries: NamespaceEntry[];
  links: LinkContext;
}

export function NamespacesTab({ entries, links }: NamespacesTabProps) {
  const clusters = [...new Set(entries.map((entry) => entry.row.cluster))];

  if (clusters.length === 0) {
    return <Note>{noMatchText("runtime")}</Note>;
  }
  return (
    <div className="space-y-4">
      {clusters.map((cluster) => (
        <ClusterTable
          key={cluster}
          cluster={cluster}
          entries={entries.filter((entry) => entry.row.cluster === cluster)}
          links={links}
        />
      ))}
    </div>
  );
}

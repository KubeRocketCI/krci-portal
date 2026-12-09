import { DEFECTDOJO_SEVERITIES, type DefectDojoSeverity, type SeverityCounts } from "@my-project/shared";
import { Fragment } from "react";
import { cn } from "@/core/utils/classname";
import { CHIP_LINK_CLASS, CHIP_LINK_TEXT_CLASS, chipLinkName, type ChipLinkTarget } from "../../shared/chipLink";
import { ChipLinkAnchor } from "../../shared/ChipLinkAnchor";
import { SeverityCountBadge } from "../../shared/SeverityCountBadge";

export interface SeverityCountsRowProps {
  /** Active findings by severity. `null`: there are no counts, shown as dashes and never as zeros. */
  counts: Readonly<SeverityCounts> | null;
  /** What is counted, as the accessible name of the group: "Built image", "Running in demo / dev". */
  label: string;
  /** Why there are no counts, for the accessible name of a dash: "no scan data", "no vulnerability report". */
  missing?: string;
  /** Only the severities that have a finding: a chip each, for a narrow table cell. */
  activeOnly?: boolean;
  /** The severities to print, in this order: `["Critical", "High"]` for the figures that ask for action now. */
  only?: readonly DefectDojoSeverity[];
  /**
   * The text of a chip: the letter before it ("C", the default), the word before it ("Critical"), or the word in it,
   * the soft chip of a ranked row ("Critical 3"). A zero and a dash keep the word before them.
   */
  labelStyle?: "initial" | "name" | "inside";
  /**
   * Where the chip of a severity leads: the label and the chip are then one link. A zero and a dash are never links.
   * Leave it out inside a card that is one link: its chips are inert.
   */
  linkFor?: (severity: DefectDojoSeverity) => ChipLinkTarget | undefined;
  /** Merged over the group's classes: `contents` lets the chips wrap as items of the parent's flex container. */
  className?: string;
}

export function SeverityCountsRow({
  counts,
  label,
  missing = "no scan data",
  activeOnly = false,
  only = DEFECTDOJO_SEVERITIES,
  labelStyle = "initial",
  linkFor,
  className,
}: SeverityCountsRowProps) {
  const severities = activeOnly ? only.filter((severity) => (counts?.[severity] ?? 0) > 0) : only;

  return (
    <div role="group" aria-label={label} className={cn("flex flex-wrap items-center gap-x-3 gap-y-1", className)}>
      {severities.map((severity) => {
        const count = counts ? counts[severity] : null;
        const text = labelStyle === "initial" ? severity.charAt(0) : severity;
        const link = count ? linkFor?.(severity) : undefined;

        if (labelStyle === "inside" && count) {
          return (
            <Fragment key={severity}>
              <SeverityCountBadge
                severity={severity}
                count={count}
                label={severity}
                tone="soft"
                size="sm"
                link={link}
                expanded={link && `${severity} ${count}`}
                ariaLabel={link ? undefined : `${severity}: ${count}`}
              />{" "}
            </Fragment>
          );
        }

        // The spaces are not drawn between flex items, but they keep the words of the text apart, as in the names.
        const item = link ? (
          <ChipLinkAnchor
            link={link}
            name={chipLinkName({
              visible: `${text} ${count}`,
              expanded: `${severity} ${count}`,
              linkLabel: link.linkLabel,
            })}
            className={cn("flex items-center gap-1 rounded-full", CHIP_LINK_CLASS)}
          >
            <span className={cn("text-muted-foreground text-xs", CHIP_LINK_TEXT_CLASS)}>{text}</span>{" "}
            <SeverityCountBadge severity={severity} count={count} />
          </ChipLinkAnchor>
        ) : (
          <span className="flex items-center gap-1">
            <span className="text-muted-foreground text-xs" aria-hidden>
              {text}
            </span>{" "}
            <SeverityCountBadge severity={severity} count={count} ariaLabel={`${severity}: ${count ?? missing}`} />
          </span>
        );

        return <Fragment key={severity}>{item} </Fragment>;
      })}
    </div>
  );
}

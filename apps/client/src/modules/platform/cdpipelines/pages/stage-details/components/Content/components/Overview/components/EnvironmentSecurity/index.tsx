import {
  hasActiveFindings,
  type EnvironmentSummaryData,
  type EnvironmentSummaryInput,
  type SeverityCounts,
} from "@my-project/shared";
import type { ComponentProps, ReactNode } from "react";
import { Card } from "@/core/components/ui/card";
import { cn } from "@/core/utils/classname";
import { useEnvironmentSummary } from "@/modules/platform/cdpipelines/pages/stage-details/hooks/useEnvironmentSummary";
import {
  DEFECTDOJO_STATE_TEXT,
  LEVEL_META,
  SECRETS_TRUNCATED_NOTE,
  STATUS_WORDS,
} from "@/modules/platform/security/components/defectdojo/constants";
import { levelCaption } from "@/modules/platform/security/components/defectdojo/copy";
import { DefectDojoLink } from "@/modules/platform/security/components/defectdojo/DefectDojoLink";
import { SecurityStatus, StatusTooltipContent } from "@/modules/platform/security/components/defectdojo/SecurityStatus";
import {
  kindLine,
  statusTooltipLines,
} from "@/modules/platform/security/components/defectdojo/SecurityStatus/statusCopy";
import type { TipLine } from "@/modules/platform/security/components/defectdojo/SecurityStatus/types";
import { placeLabel } from "@/modules/platform/security/components/defectdojo/utils";
import { ChipLinkAnchor } from "@/modules/platform/security/components/shared/ChipLinkAnchor";
import {
  CHIP_LINK_CLASS,
  PLAIN_CHIP_LINKS_CLASS,
  chipLinkName,
  type ChipLinkTarget,
} from "@/modules/platform/security/components/shared/chipLink";
import { describeCountsLine } from "@/modules/platform/security/components/shared/counts";
import { SeverityBar } from "@/modules/platform/security/components/shared/SeverityBar";
import { SUBJECT } from "./copy";
import { environmentLinks } from "./environmentLinks";
import { describeEnvironment } from "./environmentView";

const CAPTION = levelCaption("runtime", `all containers of ${SUBJECT}`);
const VULNERABILITIES_CAPTION = levelCaption("runtime", `vulnerabilities of all containers of ${SUBJECT}`);
const SECRETS_CAPTION = levelCaption("runtime", `exposed secrets in all containers of ${SUBJECT}`);

function Note({ children }: { children: ReactNode }) {
  return <p className="text-muted-foreground text-xs">{children}</p>;
}

const NONE = <Note>None</Note>;
const NO_SCAN_DATA = <Note>{DEFECTDOJO_STATE_TEXT.noScanData}</Note>;

type RuntimeData = Extract<EnvironmentSummaryData["runtime"], { state: "data" }>;

const barTooltip = (lines: readonly TipLine[]): ReactNode =>
  lines.length > 0 ? <StatusTooltipContent lines={lines} /> : false;

function Figure({ title, link, children }: { title: string; link: ChipLinkTarget; children: ReactNode }) {
  return (
    <section className="min-w-0 space-y-1.5" aria-label={title}>
      <h4 className="text-foreground text-xs font-semibold">
        <ChipLinkAnchor
          link={link}
          name={chipLinkName({ visible: title, linkLabel: link.linkLabel })}
          className={cn(CHIP_LINK_CLASS, "rounded-sm")}
        >
          {title}
        </ChipLinkAnchor>
      </h4>
      {children}
    </section>
  );
}

/** The bar of the counts, or the word "None" where no severity has a finding. */
function TallBar({
  counts,
  ...bar
}: { counts: SeverityCounts } & Pick<ComponentProps<typeof SeverityBar>, "caption" | "linkFor" | "tooltip">) {
  return hasActiveFindings(counts) ? <SeverityBar counts={counts} form="tall" {...bar} /> : NONE;
}

interface FindingsBarsProps {
  runtime: RuntimeData;
  summary: EnvironmentSummaryData;
  clusterName: string;
}

function FindingsBars({ runtime, summary, clusterName }: FindingsBarsProps) {
  const links = environmentLinks({ clusterName, place: summary.place });
  const { notRunning } = summary.containers;
  const { vulnerabilities, secrets, secretsScanned, secretsTruncated, lastUpload } = runtime;

  const vulnerabilitiesTip = statusTooltipLines(
    { state: "data", counts: vulnerabilities, lastUpload },
    {
      level: "runtime",
      subject: SUBJECT,
      extraLines: notRunning > 0 ? [{ kind: "plain", text: `${STATUS_WORDS.notRunning}: ${notRunning}` }] : undefined,
    }
  );

  const secretsBody = secretsScanned ? (
    <TallBar
      counts={secrets}
      caption={SECRETS_CAPTION}
      linkFor={links.secrets.bySeverity}
      tooltip={<StatusTooltipContent lines={[kindLine("secrets", describeCountsLine(secrets))]} />}
    />
  ) : (
    NO_SCAN_DATA
  );

  // Two equal tracks from a card width of 56rem (`@4xl`); narrower, the figures stack so that no bar is too short to
  // print the labels of its blocks.
  return (
    <div className="@container">
      <div className="grid gap-x-8 gap-y-4 @4xl:grid-cols-2">
        <Figure title="Vulnerabilities" link={links.vulnerabilities.all}>
          <TallBar
            counts={vulnerabilities}
            caption={VULNERABILITIES_CAPTION}
            linkFor={links.vulnerabilities.bySeverity}
            tooltip={barTooltip(vulnerabilitiesTip)}
          />
        </Figure>
        <Figure title="Exposed secrets" link={links.secrets.all}>
          {secretsBody}
          {secretsTruncated ? <Note>{SECRETS_TRUNCATED_NOTE}</Note> : null}
        </Figure>
      </div>
    </div>
  );
}

export interface EnvironmentSecurityProps {
  environment: EnvironmentSummaryInput;
  /** The portal cluster the links open in. */
  clusterName: string;
}

/**
 * The Runtime security card of the Overview tab: the active findings of the Environment's namespace in DefectDojo as
 * two bars, vulnerabilities and, apart, exposed secrets, or the state that says why there are none.
 */
export function EnvironmentSecurity({ environment, clusterName }: EnvironmentSecurityProps) {
  const query = useEnvironmentSummary(environment);
  const { summary, status, sentence } = describeEnvironment(query);
  const Icon = LEVEL_META.runtime.icon;
  const runtime = summary?.runtime;

  return (
    <Card className={cn("mb-4 space-y-4 p-5", PLAIN_CHIP_LINKS_CLASS)} data-testid="environment-security">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <div className="flex items-center gap-2">
            <Icon className="text-muted-foreground size-4" aria-hidden />
            <h3 className="text-foreground font-medium">Runtime security</h3>
          </div>
          {status ? (
            <SecurityStatus
              value={status}
              caption={CAPTION}
              level="runtime"
              subject={SUBJECT}
              size="md"
              showDate
              // The sentence beside the chip says what its tooltip would.
              tooltip={sentence === null ? undefined : false}
              onRetry={() => void query.refetch()}
              isRetrying={query.isFetching}
            />
          ) : null}
          {sentence ? <Note>{sentence}</Note> : null}
        </div>
        {summary ? (
          <DefectDojoLink
            href={summary.runtime.url}
            label={`DefectDojo, ${placeLabel(summary.place)}`}
            className="hover:no-underline"
          >
            DefectDojo
          </DefectDojoLink>
        ) : null}
      </div>
      {summary && runtime?.state === "data" ? (
        <FindingsBars runtime={runtime} summary={summary} clusterName={clusterName} />
      ) : null}
    </Card>
  );
}

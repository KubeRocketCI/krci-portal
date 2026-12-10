import React from "react";
import { CircleDashed } from "lucide-react";
import {
  runtimeContainerKey,
  runtimeContainerRef,
  type CodebaseFindingsInput,
  type CodebaseScan,
  type RuntimeLevel,
} from "@my-project/shared";
import { Badge } from "@/core/components/ui/badge";
import { Card } from "@/core/components/ui/card";
import { cn } from "@/core/utils/classname";
import { useClusterStore } from "@/k8s/store";
import { NO_VALUE } from "@/modules/platform/security/components/defectdojo/constants";
import { DefectDojoLink } from "@/modules/platform/security/components/defectdojo/DefectDojoLink";
import { EnvironmentLink } from "@/modules/platform/security/components/defectdojo/FoundIn";
import { SecretsChip } from "@/modules/platform/security/components/defectdojo/SecretsChip";
import { SeverityCountsRow } from "@/modules/platform/security/components/defectdojo/SeverityCountsRow";
import { environmentLabel, formatScanTime } from "@/modules/platform/security/components/defectdojo/utils";
import { NO_ENVIRONMENT_HINT } from "../../constants";
import type { SecurityFindingsFocus } from "../../types";
import { containerLabel, containerTestUrl } from "../../utils";
import { scanRowTarget } from "../ScanTable/rows";
import { ComponentGroups } from "./ComponentGroups";
import { pairBuiltWithRunning, type RunningCounterpart } from "./utils";

export interface BuiltVersusRunningProps {
  codebase: CodebaseFindingsInput;
  /** The scan of the codebase's own image: the built side. */
  scan: CodebaseScan;
  /** Another scan of the branch shares the image: the Built card names the scanner. */
  named: boolean;
  /** The containers that run in the Environments: the running side. */
  runtime: RuntimeLevel;
  /** Its running cards come first. */
  focus: SecurityFindingsFocus | null;
}

/** The lines of a card's identity: stacked, and at `@4xl` each one an item of the strip of facts. */
const IDENTITY_CLASS = "space-y-0.5 @4xl:contents";

const CARD_TITLE_CLASS = "text-foreground flex flex-wrap items-center gap-x-1 text-sm leading-7 font-semibold";

/** The icon link of a line of facts: one text line high, so the line and a collapsed card stay low. */
const FACT_LINK_CLASS = "h-6";

interface UploadFactsProps {
  /** `undefined`: no report counts triaged findings. */
  triaged?: number;
  date: string;
  /** The DefectDojo test, and what it is the test of. */
  test?: { href: string; of: string };
}

/** The line of a card with the triaged findings, the last upload and the DefectDojo link of the test. */
function UploadFacts({ triaged, date, test }: UploadFactsProps) {
  return (
    <div className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
      {triaged !== undefined && <span>{triaged} triaged</span>}
      <span>Last upload {formatScanTime(date)}</span>
      {test && <DefectDojoLink href={test.href} label={`Test of ${test.of}`} className={FACT_LINK_CLASS} />}
    </div>
  );
}

interface ComparisonCardProps extends React.HTMLAttributes<HTMLDivElement> {
  facts: React.ReactNode;
  components: React.ReactNode;
}

/**
 * A card of the comparison, laid out by the width of the view (the `@container` of `BuiltVersusRunning`), not of the
 * window: the view sits in a table row that can be narrower than the window.
 */
function ComparisonCard({ facts, components, className, ...props }: ComparisonCardProps) {
  return (
    <Card className={cn("p-4", className)} {...props}>
      <div className="grid items-start gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-col gap-3 @4xl:flex-row @4xl:flex-wrap @4xl:items-center @4xl:gap-x-8 @4xl:gap-y-1">
          {facts}
        </div>
        {components && <div className="min-w-0">{components}</div>}
      </div>
    </Card>
  );
}

function BuiltCard({ codebase, scan, named }: Pick<BuiltVersusRunningProps, "codebase" | "scan" | "named">) {
  const headingId = React.useId();
  const title = scanRowTarget(scan, named);

  return (
    <ComparisonCard
      role="group"
      aria-labelledby={headingId}
      facts={
        <>
          <div className={IDENTITY_CLASS}>
            <h4 id={headingId} className={CARD_TITLE_CLASS}>
              Built image
            </h4>
            <p className="text-muted-foreground text-xs break-all">{scan.ref.image}</p>
            <p className="text-xs">
              {named ? `${scan.ref.scanner}, branch ${scan.ref.branch}` : `Branch ${scan.ref.branch}`}
            </p>
            <p className="text-xs">
              <span className="text-muted-foreground">Image tag </span>
              <span className="break-all">{scan.version || NO_VALUE}</span>
            </p>
          </div>
          <SeverityCountsRow counts={scan.counts} label={`Counts of ${title}`} />
          <UploadFacts triaged={scan.triaged} date={scan.date} test={{ href: scan.testUrl, of: title }} />
        </>
      }
      components={<ComponentGroups codebase={codebase} scan={scan.ref} label={`Built image, ${title}`} />}
    />
  );
}

function TagChip({ sameTag }: { sameTag: boolean | null }) {
  if (sameTag === null) return null;
  return sameTag ? (
    <Badge variant="success">Same image tag</Badge>
  ) : (
    <Badge variant="warning">Different image tags</Badge>
  );
}

interface RunningCardProps {
  codebase: CodebaseFindingsInput;
  counterpart: RunningCounterpart;
  builtTag: string;
}

function RunningCard({ codebase, counterpart, builtTag }: RunningCardProps) {
  const clusterName = useClusterStore((state) => state.clusterName);
  const { environment, container, sameTag } = counterpart;
  const label = containerLabel(environment, container);
  const name = `Running in ${environmentLabel(environment)}: ${container.workload} / ${container.container}`;
  const { vulnerabilities, secrets } = container;
  const testUrl = containerTestUrl(container);

  return (
    <ComparisonCard
      role="group"
      aria-label={name}
      facts={
        <>
          <div className={IDENTITY_CLASS}>
            <h4 className={CARD_TITLE_CLASS}>
              Running in
              <EnvironmentLink
                clusterName={clusterName}
                namespace={codebase.namespace}
                environment={environment}
                className="h-auto w-auto"
              />
            </h4>
            <p className="text-muted-foreground text-xs break-all">
              {environment.clusterName} / {environment.namespace}
            </p>
            <p className="text-xs break-all">
              {container.workload} / {container.container}
            </p>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
              <span>
                <span className="text-muted-foreground">Image tag </span>
                <span className="break-all">{container.version || NO_VALUE}</span>
              </span>
              <TagChip sameTag={sameTag} />
            </p>
            {sameTag === false && (
              <p className="text-muted-foreground text-xs break-all">
                Built {builtTag}, running {container.version}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <SeverityCountsRow
              counts={vulnerabilities?.counts ?? null}
              label={`Counts of ${label}`}
              missing="no vulnerability report"
            />
            {secrets && <SecretsChip secrets={secrets.counts} size="sm" />}
          </div>
          <UploadFacts
            triaged={vulnerabilities?.triaged}
            date={container.date}
            test={testUrl ? { href: testUrl, of: label } : undefined}
          />
        </>
      }
      components={
        vulnerabilities && (
          <ComponentGroups
            codebase={codebase}
            scan={runtimeContainerRef(environment, container, "vulnerabilityreport")}
            label={name}
          />
        )
      }
    />
  );
}

/**
 * The own image as built against the containers that run it: the Built image card, then a card per running container
 * of that image, the focused Environment's first. The counts of the two sides are never added: the CI scan and the
 * runtime operator are configured differently.
 */
export function BuiltVersusRunning({ codebase, scan, named, runtime, focus }: BuiltVersusRunningProps) {
  const counterparts = pairBuiltWithRunning(scan, runtime, focus);

  return (
    <div className="@container flex flex-col gap-3">
      <BuiltCard codebase={codebase} scan={scan} named={named} />
      {counterparts.length === 0 ? (
        <div className="text-muted-foreground flex items-start gap-2 rounded-lg border border-dashed p-4 text-sm">
          <CircleDashed className="mt-0.5 size-4 shrink-0" aria-hidden />
          {runtime.environments.length === 0 ? NO_ENVIRONMENT_HINT : "No Environment runs this image."}
        </div>
      ) : (
        counterparts.map((counterpart) => (
          <RunningCard
            key={runtimeContainerKey(counterpart.environment, counterpart.container)}
            codebase={codebase}
            counterpart={counterpart}
            builtTag={scan.version}
          />
        ))
      )}
    </div>
  );
}

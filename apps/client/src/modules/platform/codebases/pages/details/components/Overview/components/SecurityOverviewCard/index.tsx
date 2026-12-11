import { DEFECTDOJO_LEVELS, type CodebaseFindingsInput, type DefectDojoLevel, type StageRef } from "@my-project/shared";
import { ChevronRight, ShieldAlert } from "lucide-react";
import type { ReactNode } from "react";
import { Card } from "@/core/components/ui/card";
import { ABOVE_STRETCHED_LINK } from "@/core/constants/stretched-link";
import { cn } from "@/core/utils/classname";
import { capitalizeFirstLetter } from "@/core/utils/format/capitalizeFirstLetter";
import { LEVEL_META, LOADING_STATUS_LABEL } from "@/modules/platform/security/components/defectdojo/constants";
import {
  PROJECT_SUBJECT,
  levelCaption,
  projectFindingsLabel,
} from "@/modules/platform/security/components/defectdojo/copy";
import { projectFindingsTarget } from "@/modules/platform/security/components/defectdojo/ListLinks/targets";
import { SecurityStatus } from "@/modules/platform/security/components/defectdojo/SecurityStatus";
import { LevelVerdictStatus } from "@/modules/platform/security/components/defectdojo/SecurityStatus/LevelVerdictStatus";
import { ChipLinkAnchor } from "@/modules/platform/security/components/shared/ChipLinkAnchor";
import { PLAIN_CHIP_LINKS_CLASS, type ChipLinkTarget } from "@/modules/platform/security/components/shared/chipLink";
import { useCodebaseSecurityLine } from "../../hooks/useCodebaseSecurityLine";
import { securityCardModel, type SecurityCardModel } from "./model";

const SLOT_CLASS = "col-span-2 row-start-2 min-w-0 @[60rem]:col-span-1 @[60rem]:col-start-2 @[60rem]:row-start-1";

const SEGMENTS_CLASS = cn(SLOT_CLASS, "grid gap-3 @3xl:grid-cols-3 @3xl:gap-4");

/** A rule before a segment with something before it: a segment from 48rem of card, the heading from 60rem. */
const SEGMENT_RULE_CLASS = "@3xl:not-first:border-l @3xl:not-first:pl-4 @[60rem]:border-l @[60rem]:pl-4";

export interface SecurityOverviewCardProps {
  codebase: CodebaseFindingsInput;
  /** The portal cluster the links open in. */
  clusterName: string;
}

function Segment({ level, caption, children }: { level: DefectDojoLevel; caption: string; children: ReactNode }) {
  const Icon = LEVEL_META[level].icon;

  return (
    <div className={cn("flex min-w-0 flex-col gap-1", SEGMENT_RULE_CLASS)} data-testid={`security-card-${level}`}>
      <span className="flex items-center gap-2">
        <Icon className="text-muted-foreground size-4 shrink-0" aria-hidden />
        {children}
      </span>
      <span className="text-muted-foreground text-xs" aria-hidden>
        {caption}
      </span>
    </div>
  );
}

interface CardContentProps {
  model: SecurityCardModel;
  tabLink: (environment?: StageRef) => ChipLinkTarget;
  stateCaption: string;
  onRetry: () => void;
  isRetrying: boolean;
}

function CardContent({ model, tabLink, stateCaption, onRetry, isRetrying }: CardContentProps) {
  switch (model.kind) {
    case "levels":
      return (
        <div className={SEGMENTS_CLASS}>
          {DEFECTDOJO_LEVELS.map((level) => {
            const verdict = model.verdicts[level];
            const caption = levelCaption(level, verdict.covers);
            return (
              <Segment key={level} level={level} caption={caption}>
                {/* Above the card's link, so that the pointer opens the tooltip: a state chip, no link, takes the click.
                    Chips that need more room than the segment has wrap inside it. */}
                <LevelVerdictStatus
                  level={level}
                  verdict={verdict}
                  caption={caption}
                  link={tabLink(verdict.environment)}
                  className={cn(ABOVE_STRETCHED_LINK, "flex-wrap")}
                />
              </Segment>
            );
          })}
        </div>
      );
    case "loading":
      return (
        <div role="status" aria-label={LOADING_STATUS_LABEL} className={SEGMENTS_CLASS}>
          {DEFECTDOJO_LEVELS.map((level) => (
            <Segment key={level} level={level} caption={LEVEL_META[level].label}>
              <span aria-hidden className="inline-flex">
                <SecurityStatus value={{ state: "loading" }} level={level} subject={PROJECT_SUBJECT} size="md" />
              </span>
            </Segment>
          ))}
        </div>
      );
    case "state":
      return (
        <div className={SLOT_CLASS}>
          {/* The status element takes a level and a subject; only a No scan data sentence reads them. */}
          <SecurityStatus
            value={model.value}
            caption={stateCaption}
            level="code"
            subject={PROJECT_SUBJECT}
            size="md"
            onRetry={onRetry}
            isRetrying={isRetrying}
            className={ABOVE_STRETCHED_LINK}
          />
        </div>
      );
  }
}

/**
 * The verdict of each level, as on the level cards of the "Security Findings" tab. A data or Clean verdict links to
 * that tab above the card's own link to it; the Runtime link and the card's own open it on the Environment of the
 * Runtime verdict.
 */
export function SecurityOverviewCard({ codebase, clusterName }: SecurityOverviewCardProps) {
  const query = useCodebaseSecurityLine(codebase);
  const model = securityCardModel(query);
  const environment = model.kind === "levels" ? model.verdicts.runtime.environment : undefined;
  const tabLink = (place?: StageRef) =>
    projectFindingsTarget({ clusterName, namespace: codebase.namespace, project: codebase.name, environment: place });
  const name = capitalizeFirstLetter(projectFindingsLabel(codebase.name, environment));

  return (
    <Card
      className={cn("hover:border-primary/50 @container relative border", PLAIN_CHIP_LINKS_CLASS)}
      data-testid="codebase-security-card"
    >
      <ChipLinkAnchor
        link={tabLink(environment)}
        name={name}
        className="focus-visible:ring-ring absolute inset-0 rounded-lg focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
      >
        {null}
      </ChipLinkAnchor>
      <div className="pointer-events-none relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 px-4 py-3 @[60rem]:grid-cols-[auto_minmax(0,1fr)_auto]">
        <span className="col-start-1 row-start-1 flex items-center gap-2 text-sm font-medium">
          <ShieldAlert className="size-4 shrink-0" aria-hidden />
          Security findings
        </span>
        <CardContent
          model={model}
          tabLink={tabLink}
          stateCaption={name}
          onRetry={() => void query.refetch()}
          isRetrying={query.isFetching}
        />
        <ChevronRight
          className="text-muted-foreground col-start-2 row-start-1 size-4 shrink-0 justify-self-end @[60rem]:col-start-3"
          aria-hidden
        />
      </div>
    </Card>
  );
}

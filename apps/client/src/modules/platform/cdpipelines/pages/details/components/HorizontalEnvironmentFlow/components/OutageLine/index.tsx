import { LEVEL_META } from "@/modules/platform/security/components/defectdojo/constants";
import { SecurityStatus } from "@/modules/platform/security/components/defectdojo/SecurityStatus";
import { ENVIRONMENT_SUBJECT } from "@/modules/platform/security/components/defectdojo/copy";
import type { OutageStatus } from "../../hooks/useEnvironmentsSecurity";

/** What the cards count, the context of a state of the whole answer. */
const OUTAGE_LABEL = "Runtime vulnerabilities";

export interface OutageLineProps {
  status: OutageStatus;
  onRetry: () => void;
  isRetrying: boolean;
}

/** A state of the whole answer, printed once above the row with at most one Retry, in place of a block in every card. */
export function OutageLine({ status, onRetry, isRetrying }: OutageLineProps) {
  const Icon = LEVEL_META.runtime.icon;

  return (
    <div className="text-muted-foreground mb-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
      {/* The chip's name starts with the same caption, so a reader hears it once. */}
      <p className="flex items-center gap-1.5" aria-hidden>
        <Icon className="size-3 shrink-0" aria-hidden />
        {OUTAGE_LABEL}
      </p>
      <SecurityStatus
        value={status}
        caption={OUTAGE_LABEL}
        level="runtime"
        subject={ENVIRONMENT_SUBJECT}
        onRetry={onRetry}
        isRetrying={isRetrying}
      />
    </div>
  );
}

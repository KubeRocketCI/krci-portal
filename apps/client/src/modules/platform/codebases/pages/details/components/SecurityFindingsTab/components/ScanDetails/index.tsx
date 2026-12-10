import React from "react";
import type { CodebaseFindingsInput, CodebaseScan, RuntimeLevel } from "@my-project/shared";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs";
import { useRevealOnChange } from "@/core/hooks/useRevealOnChange";
import { REVEAL_SCROLL_MARGIN_CLASS } from "@/core/utils/reveal";
import type { SecurityFindingsFocus } from "../../types";
import { BuiltVersusRunning } from "../BuiltVersusRunning";
import { ScanFindings } from "../ScanFindings";
import { scanRowTarget } from "../ScanTable/rows";

export interface ScanDetailsProps {
  codebase: CodebaseFindingsInput;
  scan: CodebaseScan;
  /** Another scan of the branch shares the image: the views name the scanner. */
  named: boolean;
  runtime: RuntimeLevel;
  focus: SecurityFindingsFocus | null;
}

type View = "findings" | "built-versus-running";

/**
 * The two views of the own image. The view a click opens can be much shorter than the one it replaces, and the
 * browser then clamps the scroll: the opened view is revealed, by a vertical scroll only (the row sits in a table that
 * scrolls sideways in a narrow window) and with no mark. Radix mounts only the selected panel: it is the target.
 */
function OwnImageViews({ codebase, scan, named, runtime, focus }: ScanDetailsProps) {
  const title = scanRowTarget(scan, named);
  const [view, setView] = React.useState<View>("findings");
  const { targetRef, request } = useRevealOnChange<View, HTMLDivElement>(view, {
    block: "nearest",
    axis: "vertical",
    mark: false,
  });

  return (
    <Tabs
      value={view}
      onValueChange={(next) => {
        request(next as View);
        setView(next as View);
      }}
    >
      <TabsList aria-label={`Views of ${title}`}>
        <TabsTrigger value="findings">Findings</TabsTrigger>
        <TabsTrigger value="built-versus-running">Built vs running</TabsTrigger>
      </TabsList>
      <TabsContent
        ref={view === "findings" ? targetRef : undefined}
        value="findings"
        className={REVEAL_SCROLL_MARGIN_CLASS}
      >
        <ScanFindings codebase={codebase} scan={scan} title={title} />
      </TabsContent>
      <TabsContent
        ref={view === "built-versus-running" ? targetRef : undefined}
        value="built-versus-running"
        className={REVEAL_SCROLL_MARGIN_CLASS}
      >
        <BuiltVersusRunning codebase={codebase} scan={scan} named={named} runtime={runtime} focus={focus} />
      </TabsContent>
    </Tabs>
  );
}

/** What a scan row opens: its findings, and for the own image also its comparison with the running containers. */
export function ScanDetails(props: ScanDetailsProps) {
  if (!props.scan.ownImage) {
    return <ScanFindings codebase={props.codebase} scan={props.scan} title={scanRowTarget(props.scan, props.named)} />;
  }
  return <OwnImageViews {...props} />;
}

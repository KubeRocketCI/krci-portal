import * as React from "react";
import type { TextWithTooltipProps } from "@/core/components/TextWithTooltip/types";

/** Anchor props plus the cell-link extras. `href`, `onClick`, etc. arrive from the router via `createLink`. */
export interface CellLinkBaseProps extends React.ComponentPropsWithoutRef<"a"> {
  /** `null`, `undefined` and `""` render the `TextWithTooltip` fallback. */
  text: TextWithTooltipProps["text"];
  /** Leading icon. A component renders muted and `shrink-0`; an element renders as given. */
  icon?: CellLinkIcon;
  /** Renders the icon alone and no text. `CellExternalLink` demands an `aria-label` for it. */
  iconOnly?: boolean;
  /**
   * For a value that must be read whole beside other text. The link takes the font of its cell, wraps its text in full,
   * and is as tall as the text, so the first line sits level with the text beside it.
   * Default: one clamped line with a tooltip, in a button-sized row.
   */
  wrap?: boolean;
}

type CellLinkIcon = React.ComponentType<{ className?: string }> | React.ReactElement;

type CellExternalLinkAnchorProps = Omit<
  CellLinkBaseProps,
  "children" | "href" | "target" | "rel" | "text" | "icon" | "iconOnly"
> & { href: string };

/**
 * Props of `CellExternalLink`. `target` and `rel` are fixed; other anchor props pass through.
 * A link is named by its `text`; an icon-only link has no text, so it is named by its `aria-label`.
 */
export type CellExternalLinkProps = CellExternalLinkAnchorProps &
  (
    | { text: CellLinkBaseProps["text"]; icon?: CellLinkIcon; iconOnly?: never }
    | { iconOnly: true; icon: CellLinkIcon; "aria-label": string; text?: never }
  );

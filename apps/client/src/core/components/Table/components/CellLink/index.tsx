import * as React from "react";
import { createLink } from "@tanstack/react-router";
import { Button } from "@/core/components/ui/button";
import { TextWithTooltip } from "@/core/components/TextWithTooltip";
import { cn } from "@/core/utils/classname";
import type { CellLinkBaseProps, CellExternalLinkProps } from "./types";

/** The Button size sets a 36 px height; `wrap` takes it away, and takes the font of the cell. */
const WRAP_LINK_CLASS = "h-auto items-start text-[length:inherit]";

/** No clamp, and `min-w-0` lets a long word give way to the width of the cell. */
const WRAP_TEXT_CLASS = "line-clamp-none min-w-0 text-[length:inherit] leading-[inherit]";

/**
 * The "icon plus name that links somewhere" table cell markup. One look for every name
 * column: the primary-coloured button link. `text` is the only content rendered (none when `iconOnly`); any
 * `children` the router passes through `anchorProps` is overridden by the JSX below.
 * The Button's size pads a link that holds an icon (`has-[>svg]:px-3`); a cell link has no padding of its own.
 */
const CellLinkBase = React.forwardRef<HTMLAnchorElement, CellLinkBaseProps>(
  ({ text, icon: Icon, iconOnly = false, wrap = false, className, ...anchorProps }, ref) => (
    <Button
      data-slot="cell-link"
      variant="link"
      asChild
      className={cn("w-full justify-start p-0 whitespace-normal has-[>svg]:px-0", wrap && WRAP_LINK_CLASS, className)}
    >
      <a ref={ref} {...anchorProps}>
        {React.isValidElement(Icon) ? Icon : Icon && <Icon className="text-muted-foreground/70 shrink-0" />}
        {!iconOnly && <TextWithTooltip text={text} className={wrap ? WRAP_TEXT_CLASS : undefined} />}
      </a>
    </Button>
  )
);
CellLinkBase.displayName = "CellLinkBase";

/** Navigates in place. `to` and `params` infer from the registered route tree. */
export const CellLink = createLink(CellLinkBase);

/** Opens `href` in a new tab with `rel="noopener noreferrer"`. */
export function CellExternalLink({ href, ...rest }: CellExternalLinkProps) {
  return <CellLinkBase href={href} target="_blank" rel="noopener noreferrer" text={null} {...rest} />;
}

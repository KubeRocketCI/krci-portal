import { Slot } from "@radix-ui/react-slot";
import type React from "react";
import type { ChipLinkTarget } from "../chipLink";

export interface ChipLinkAnchorProps extends React.HTMLAttributes<HTMLElement> {
  link: ChipLinkTarget;
  /** The accessible name, from `chipLinkName`. */
  name: string;
  ref?: React.Ref<HTMLElement>;
  children: React.ReactNode;
}

/**
 * The anchor of `link` around `children`, named by `name`, with no `title`: the tooltip is the only hover. The other
 * props (the classes of the chip, the trigger props of a tooltip) reach the anchor.
 */
export function ChipLinkAnchor({ link, name, children, ...props }: ChipLinkAnchorProps) {
  const anchor =
    "href" in link ? (
      <a href={link.href} target="_blank" rel="noopener noreferrer" aria-label={name}>
        {children}
      </a>
    ) : (
      link.render({ children, "aria-label": name })
    );

  return <Slot {...props}>{anchor}</Slot>;
}

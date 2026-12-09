import type React from "react";

export interface ChipAnchorProps {
  children: React.ReactNode;
  "aria-label": string;
}

/**
 * Where a chip, a status element or a bar block leads. `href` is an external page, always opened in a new tab.
 * `render` draws any internal link, a router `Link` or an in-page anchor, and keeps it typed at the call site:
 * `{ render: (anchor) => <Link to={PATH} params={...} search={...} {...anchor} /> }`. `linkLabel` describes what the
 * link opens and ends its accessible name: "security findings of test-go-app in demo / dev".
 */
export type ChipLinkTarget = { linkLabel?: string } & (
  { href: string } | { render: (anchor: ChipAnchorProps) => React.ReactElement }
);

/**
 * The look of a chip link: the pointer, the focus ring, and an underline on hover unless `PLAIN_CHIP_LINKS_CLASS` is
 * set on the link or on any ancestor. A surface that builds its own link around more than a chip puts it on the link.
 */
export const CHIP_LINK_CLASS =
  "group/chip cursor-pointer underline-offset-4 outline-none hover:[text-decoration-line:var(--chip-link-decoration,underline)] focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Turns the hover underline of every chip link inside off, at any depth: for a card or a summary row, and for a table
 * cell that sets it. A table keeps the underline otherwise.
 */
export const PLAIN_CHIP_LINKS_CLASS = "[--chip-link-decoration:none]";

/**
 * The text of a box of its own (an inline-flex chip) inside a chip link: the link's underline does not reach into such
 * a box. The chips (`SeverityCountBadge`, `StatusChip`) carry it; other text passes it.
 */
export const CHIP_LINK_TEXT_CLASS =
  "underline-offset-4 group-hover/chip:[text-decoration-line:var(--chip-link-decoration,underline)]";

/** Grouped and plain digits compare equal: "High 1,604" is "High 1604". */
const normalized = (text: string) =>
  text
    .replace(/(\d),(?=\d{3}\b)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();

export interface ChipLinkNameParts {
  /** What the verdict counts, when shown or implied: "Runtime · all containers of this Environment". */
  caption?: string;
  /** What the link prints, in reading order: "High 2, 1 secret", "C 212"; empty for a block that prints nothing. */
  visible: string;
  /** The same in full words, where the link prints less: "Critical 212"; left out when equal to `visible`. */
  expanded?: string;
  linkLabel?: string;
}

/**
 * The one accessible name of a link of the security views: "{caption}: {visible}, {expanded}, {linkLabel}", each part
 * only when present. The visible text follows the caption, so that a voice command naming what is on screen finds it.
 */
export function chipLinkName({ caption, visible, expanded, linkLabel }: ChipLinkNameParts): string {
  const shown = caption && visible ? `${caption}: ${visible}` : caption || visible;
  const full = expanded && normalized(expanded) !== normalized(visible) ? expanded : undefined;

  return [shown, full, linkLabel].filter(Boolean).join(", ");
}

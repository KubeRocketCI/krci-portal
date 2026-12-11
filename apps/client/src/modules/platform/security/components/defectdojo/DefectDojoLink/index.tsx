import { ExternalLink } from "lucide-react";
import { CellExternalLink } from "@/core/components/Table/components/CellLink";
import { cn } from "@/core/utils/classname";

export interface DefectDojoLinkProps {
  href: string;
  /** Visible text. Without it the link is an icon. */
  children?: string;
  /** Names the object the link opens. Starts with the visible text, so the name holds what the link shows. */
  label: string;
  /** The full text where `label` is a shortened form of it. It is the tooltip and the description of the link. */
  description?: string;
  /** The text wraps in full and takes the font of its cell: for a value that is read whole, beside other text. */
  wrap?: boolean;
  className?: string;
}

/** Link into the DefectDojo UI, opened in a new tab. DefectDojo decides who may open the page. */
export function DefectDojoLink({ href, children, label, description, wrap, className }: DefectDojoLinkProps) {
  const common = {
    href,
    icon: ExternalLink,
    "aria-label": `${label} (opens DefectDojo in a new tab)`,
    title: description ?? label,
    className: cn("w-auto", className),
  };

  return children ? (
    <CellExternalLink {...common} text={children} wrap={wrap} />
  ) : (
    <CellExternalLink {...common} iconOnly />
  );
}

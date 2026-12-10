import { Button } from "@/core/components/ui/button";
import { Copy, CopyCheck } from "lucide-react";
import { useCopyFeedback } from "@/core/hooks/useCopyFeedback";
import { copyToClipboard } from "@/core/utils/clipboard";

export const CopyButton = ({
  text,
  size = "small",
  label = "Copy",
}: {
  text: string;
  size?: "medium" | "small";
  label?: string;
}) => {
  const iconSize = size === "medium" ? 16 : 13;
  const shadcnSize = size === "medium" ? "default" : "icon-xs";

  const { copied, markCopied } = useCopyFeedback();

  const handleClickCopy = async () => {
    if (await copyToClipboard(text)) markCopied();
  };

  return (
    <Button
      onClick={handleClickCopy}
      aria-label={label}
      variant="ghost"
      size={shadcnSize}
      className="min-w-0 shrink-0 rounded p-1 opacity-60 transition-all hover:bg-slate-100 hover:opacity-100"
    >
      {copied ? (
        <CopyCheck width={iconSize} height={iconSize} className="text-slate-500" />
      ) : (
        <Copy width={iconSize} height={iconSize} className="text-slate-500" />
      )}
    </Button>
  );
};

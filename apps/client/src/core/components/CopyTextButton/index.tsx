import React from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/core/components/ui/button";
import { useCopyFeedback } from "@/core/hooks/useCopyFeedback";
import { copyToClipboard } from "@/core/utils/clipboard";

interface CopyTextButtonProps {
  text: string | undefined;
  label: string;
  disabled?: boolean;
}

export function CopyTextButton({ text, label, disabled }: CopyTextButtonProps) {
  const { copied, markCopied } = useCopyFeedback();
  const [lastCopy, setLastCopy] = React.useState<{ text: string; ok: boolean }>();
  const result = lastCopy?.text === text ? lastCopy : undefined;

  const copy = async () => {
    if (!text) return;
    const ok = await copyToClipboard(text);
    setLastCopy({ text, ok });
    if (ok) markCopied();
  };

  const shown = !result ? label : !result.ok ? "Copy failed" : copied ? "Copied" : label;

  return (
    <Button variant="default" size="sm" onClick={copy} disabled={disabled || !text}>
      {shown === "Copied" ? <Check /> : <Copy />}
      {shown}
    </Button>
  );
}

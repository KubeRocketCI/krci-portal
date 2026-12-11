import { Button } from "@/core/components/ui/button";
import { PRIMARY_TEXT } from "@/core/constants/primary-text";
import { cn } from "@/core/utils/classname";
import { BookOpen } from "lucide-react";

export const LearnMoreLink = ({ url }: { url: string }) => {
  return (
    <Button
      variant="ghost"
      asChild
      size="sm"
      className={cn("hover:bg-primary/10 hover:text-accent-foreground dark:hover:text-accent-foreground", PRIMARY_TEXT)}
    >
      <a href={url} target="_blank" rel="noopener noreferrer">
        <span className="flex items-center gap-1.5 text-sm">
          <BookOpen className="size-4" />
          Learn more.
        </span>
      </a>
    </Button>
  );
};

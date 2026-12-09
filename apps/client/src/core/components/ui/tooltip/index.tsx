import * as React from "react";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import { cn } from "@/core/utils/classname";
import { ActivityHidden } from "../activity-hidden";

function TooltipProvider({ delayDuration = 0, ...props }: React.ComponentProps<typeof TooltipPrimitive.Provider>) {
  return <TooltipPrimitive.Provider data-slot="tooltip-provider" delayDuration={delayDuration} {...props} />;
}
function TooltipRoot({ ...props }: React.ComponentProps<typeof TooltipPrimitive.Root>) {
  return (
    <TooltipProvider>
      <TooltipPrimitive.Root data-slot="tooltip" {...props} />
    </TooltipProvider>
  );
}
function TooltipTrigger({ ...props }: React.ComponentProps<typeof TooltipPrimitive.Trigger>) {
  return <TooltipPrimitive.Trigger data-slot="tooltip-trigger" {...props} />;
}
function TooltipContent({
  className,
  sideOffset = 0,
  children,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Content>) {
  return (
    <TooltipPrimitive.Portal>
      <ActivityHidden>
        <TooltipPrimitive.Content
          data-slot="tooltip-content"
          sideOffset={sideOffset}
          className={cn(
            "bg-foreground text-background animate-in fade-in-0 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 z-[1310] w-fit max-w-lg origin-(--radix-tooltip-content-transform-origin) rounded-md px-3 py-1.5 text-sm wrap-break-word",
            className
          )}
          {...props}
        >
          {children}
          <TooltipPrimitive.Arrow className="bg-foreground fill-foreground z-[1310] size-2.5 translate-y-[calc(-50%-2px)] rotate-45 rounded-[2px]" />
        </TooltipPrimitive.Content>
      </ActivityHidden>
    </TooltipPrimitive.Portal>
  );
}

export { TooltipRoot, TooltipTrigger, TooltipContent, TooltipProvider };

export interface TooltipProps {
  title: React.ReactNode;
  children: React.ReactElement;
  placement?: "top" | "right" | "bottom" | "left";
  className?: string;
  delayDuration?: number;
  /** Controlled open state. Omit both for hover and focus driven open. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function Tooltip({
  title,
  children,
  placement = "top",
  className,
  delayDuration = 0,
  open,
  onOpenChange,
}: TooltipProps) {
  return (
    <TooltipProvider delayDuration={delayDuration}>
      <TooltipPrimitive.Root data-slot="tooltip" open={open} onOpenChange={onOpenChange}>
        <TooltipTrigger asChild>{children}</TooltipTrigger>
        <TooltipContent side={placement} sideOffset={5} className={className}>
          {typeof title === "string" ? <p>{title}</p> : title}
        </TooltipContent>
      </TooltipPrimitive.Root>
    </TooltipProvider>
  );
}

export function OptionalTooltip({ title, children, ...props }: TooltipProps) {
  return title ? (
    <Tooltip title={title} {...props}>
      {children}
    </Tooltip>
  ) : (
    children
  );
}

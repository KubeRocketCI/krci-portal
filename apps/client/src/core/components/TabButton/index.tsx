import { PRIMARY_TEXT } from "@/core/constants/primary-text";
import { cn } from "@/core/utils/classname";
import type { TourHighlight } from "@/core/providers/Tabs/components/Tabs/types";

interface TabButtonProps {
  id: string;
  panelId?: string;
  label: string;
  icon?: React.ReactElement;
  isActive: boolean;
  tabIndex: 0 | -1;
  disabled?: boolean;
  tourHighlight?: TourHighlight;
  tourTabId?: string;
  onClick: () => void;
}

export function TabButton({
  id,
  panelId,
  label,
  icon,
  isActive,
  tabIndex,
  disabled,
  tourHighlight,
  tourTabId,
  onClick,
}: TabButtonProps) {
  const isTourFocusedTab = tourHighlight?.focusedTabId && tourTabId === tourHighlight.focusedTabId;
  const shouldGlow = isActive && isTourFocusedTab;

  return (
    // `aria-disabled` keeps a disabled tab focusable for the arrow keys.
    <button
      type="button"
      role="tab"
      id={id}
      aria-controls={panelId}
      aria-selected={isActive}
      aria-disabled={disabled || undefined}
      tabIndex={tabIndex}
      onClick={() => {
        if (!disabled) {
          onClick();
        }
      }}
      className={cn(
        "relative flex shrink-0 items-center gap-2 px-4 py-2.5 text-sm whitespace-nowrap transition-all duration-300",
        isActive ? PRIMARY_TEXT : "text-muted-foreground hover:text-foreground",
        disabled && "cursor-not-allowed opacity-50",
        shouldGlow && "outline-primary outline outline-2 outline-offset-2",
        shouldGlow && tourHighlight?.isNavigating && "animate-pulse"
      )}
    >
      {icon}
      {label}
      {isActive && <span className="bg-primary absolute right-0 bottom-0 left-0 h-0.5 rounded-t-full" />}
    </button>
  );
}

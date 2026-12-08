"use client";

import * as React from "react";
import { CheckIcon, ChevronsUpDownIcon, XIcon } from "lucide-react";
import { Badge } from "@/core/components/ui/badge";
import { Button } from "@/core/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/core/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/core/components/ui/popover";
import { cn } from "@/core/utils/classname";
import { toElement } from "@/core/utils/toElement";

// Helper to render an icon with proper wrapping (similar to radio group)
const renderIcon = (icon: React.ReactNode, sizeClass = "size-4"): React.ReactNode => {
  if (!icon) return null;
  return <span className={cn("flex shrink-0 items-center justify-center", sizeClass)}>{toElement(icon)}</span>;
};

const renderSeparator = (option: ComboboxOption): React.ReactNode =>
  option.kind === "separator" ? <CommandSeparator key={option.value} className="my-1" /> : null;

export interface ComboboxOption {
  value: string;
  label: string | React.ReactNode;
  disabled?: boolean;
  icon?: React.ReactNode;
  /** Extra strings matched by the search filter (cmdk `keywords`). */
  keywords?: string[];
  /**
   * "separator" renders a non-selectable cmdk CommandSeparator instead of a CommandItem.
   * `value` is still used as a React key; pick a sentinel that can't collide with real values.
   */
  kind?: "item" | "separator";
}

export interface ComboboxProps {
  options: ComboboxOption[];
  value?: string | string[];
  onValueChange?: (value: string | string[]) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  multiple?: boolean;
  maxShownItems?: number; // For multi-select, max badges shown before "+N more"
  disabled?: boolean;
  className?: string;
  id?: string;
}

// Single Select Combobox
export const Combobox = React.forwardRef<HTMLButtonElement, ComboboxProps>(
  (
    {
      options,
      value,
      onValueChange,
      placeholder = "Select option...",
      searchPlaceholder = "Search...",
      emptyText = "No option found.",
      multiple = false,
      disabled = false,
      className,
      id,
    },
    ref
  ) => {
    const [open, setOpen] = React.useState(false);
    const singleValue = multiple ? undefined : (value as string | undefined);
    const multiValues = multiple ? (value as string[] | undefined) : undefined;

    const selectedOption = singleValue ? options.find((option) => option.value === singleValue) : undefined;
    const selectedLabel = selectedOption ? selectedOption.label : placeholder;

    if (multiple) {
      return (
        <ComboboxMultiple
          ref={ref}
          options={options}
          value={multiValues || []}
          onValueChange={onValueChange as ((value: string[]) => void) | undefined}
          placeholder={placeholder}
          searchPlaceholder={searchPlaceholder}
          emptyText={emptyText}
          disabled={disabled}
          className={className}
          id={id}
        />
      );
    }

    return (
      <Popover open={open} onOpenChange={setOpen} modal={false}>
        <PopoverTrigger asChild>
          <Button
            ref={ref}
            id={id}
            role="combobox"
            aria-expanded={open}
            disabled={disabled}
            variant="dark"
            className={cn("w-full justify-between py-1 font-normal normal-case shadow-none", className)}
          >
            <div className="flex min-w-0 items-center gap-2">
              {renderIcon(selectedOption?.icon)}
              {/* A text is cut with an ellipsis; an element lays itself out (it brings its own `truncate`). */}
              {typeof selectedLabel === "string" ? <span className="truncate">{selectedLabel}</span> : selectedLabel}
            </div>
            <ChevronsUpDownIcon className="ml-2 size-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="z-[1400] w-[var(--radix-popper-anchor-width)] p-0" align="start" sideOffset={4}>
          <Command>
            <CommandInput placeholder={searchPlaceholder} />
            <CommandList onWheel={(e) => e.stopPropagation()}>
              <CommandEmpty>{emptyText}</CommandEmpty>
              <CommandGroup>
                {options.map((option) => {
                  if (option.kind === "separator") return renderSeparator(option);
                  const isSelected = singleValue === option.value;
                  return (
                    <CommandItem
                      key={option.value}
                      value={option.value}
                      keywords={option.keywords}
                      disabled={option.disabled}
                      onSelect={(currentValue) => {
                        const newValue = currentValue === singleValue ? "" : currentValue;
                        onValueChange?.(newValue);
                        setOpen(false);
                      }}
                      className={cn(isSelected && "bg-accent")}
                    >
                      {renderIcon(option.icon)}
                      {option.label}
                      <CheckIcon className={cn("ml-auto size-4", isSelected ? "opacity-100" : "opacity-0")} />
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    );
  }
);

Combobox.displayName = "Combobox";

// Multi-Select Combobox with Expandable Badges
interface ComboboxMultipleProps {
  options: ComboboxOption[];
  value: string[];
  onValueChange?: (value: string[]) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  maxShownItems?: number;
  disabled?: boolean;
  className?: string;
  id?: string;
}

const ComboboxMultiple = React.forwardRef<HTMLButtonElement, ComboboxMultipleProps>(
  (
    {
      options,
      value,
      onValueChange,
      placeholder = "Select options...",
      searchPlaceholder = "Search...",
      emptyText = "No option found.",
      maxShownItems = 2,
      disabled = false,
      className,
      id,
    },
    ref
  ) => {
    const [open, setOpen] = React.useState(false);
    const [expanded, setExpanded] = React.useState(false);

    const toggleSelection = (optionValue: string) => {
      const newValue = value.includes(optionValue) ? value.filter((v) => v !== optionValue) : [...value, optionValue];
      onValueChange?.(newValue);
      setOpen(false);
    };

    const removeSelection = (optionValue: string) => {
      const newValue = value.filter((v) => v !== optionValue);
      onValueChange?.(newValue);
    };

    const visibleItems = expanded ? value : value.slice(0, maxShownItems);
    const hiddenCount = value.length - visibleItems.length;

    return (
      <Popover open={open} onOpenChange={setOpen} modal={false}>
        <PopoverTrigger asChild>
          <Button
            ref={ref}
            id={id}
            role="combobox"
            aria-expanded={open}
            disabled={disabled}
            variant="dark"
            className={cn("w-full justify-between font-normal", className)}
          >
            <div className="flex flex-wrap items-center gap-1 pr-2.5">
              {value.length > 0 ? (
                <>
                  {visibleItems.map((val) => {
                    const option = options.find((opt) => opt.value === val);
                    return option ? (
                      <Badge key={val} variant="default" className="normal-case">
                        {renderIcon(option.icon, "mr-1 size-3")}
                        {option.label}
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-4"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeSelection(val);
                          }}
                          asChild
                        >
                          <span>
                            <XIcon className="size-3" />
                          </span>
                        </Button>
                      </Badge>
                    ) : null;
                  })}
                  {hiddenCount > 0 || expanded ? (
                    <Badge
                      variant="outline"
                      onClick={(e) => {
                        e.stopPropagation();
                        setExpanded((prev) => !prev);
                      }}
                    >
                      {expanded ? "Show Less" : `+${hiddenCount} more`}
                    </Badge>
                  ) : null}
                </>
              ) : (
                <span className="text-muted-foreground">{placeholder}</span>
              )}
            </div>
            <ChevronsUpDownIcon size={16} className="text-muted-foreground/80 shrink-0" aria-hidden="true" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="z-[1400] w-[var(--radix-popper-anchor-width)] p-0" align="start" sideOffset={4}>
          <Command>
            <CommandInput placeholder={searchPlaceholder} />
            <CommandList onWheel={(e) => e.stopPropagation()}>
              <CommandEmpty>{emptyText}</CommandEmpty>
              <CommandGroup>
                {options.map((option) => {
                  if (option.kind === "separator") return renderSeparator(option);
                  const isSelected = value.includes(option.value);
                  return (
                    <CommandItem
                      key={option.value}
                      value={option.value}
                      keywords={option.keywords}
                      disabled={option.disabled}
                      onSelect={() => toggleSelection(option.value)}
                      className={cn(isSelected && "bg-accent")}
                    >
                      {renderIcon(option.icon)}
                      <span className="truncate">{option.label}</span>
                      {isSelected && <CheckIcon size={16} className="ml-auto" />}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    );
  }
);

ComboboxMultiple.displayName = "ComboboxMultiple";

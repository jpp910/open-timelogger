"use client";

import { cn } from "@/lib/utils";

// Segmented button group (PT/EN switcher): secondary background, the selected one in card.
// 40 px high, to press with a finger.
export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
  className,
}: {
  label: string;
  value: T | undefined;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("inline-flex gap-0.5 rounded-full bg-secondary p-[3px]", className)}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            disabled={disabled}
            onClick={() => !active && onChange(option.value)}
            className={cn(
              "h-10 min-w-11 rounded-full px-2.5 text-xs font-semibold text-foreground transition-colors duration-(--duration-fast) ease-out",
              active ? "bg-card" : "bg-transparent hover:bg-card/60",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

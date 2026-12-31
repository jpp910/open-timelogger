"use client";

import { cn } from "@/lib/utils";

// Segmented button group (PT/EN switcher): secondary background, the selected one in card.
// Looks 28 px high, as in Open Transcriber; each button takes 40 px, to press with a finger.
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
      className={cn(
        "inline-flex h-[34px] items-center gap-0.5 rounded-full bg-secondary px-[3px]",
        className,
      )}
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
            className="group/option flex h-10 items-center outline-none"
          >
            <span
              className={cn(
                "inline-flex h-7 min-w-10 items-center justify-center rounded-full px-2.5 text-xs font-semibold text-foreground transition-colors duration-(--duration-fast) ease-out group-focus-visible/option:ring-3 group-focus-visible/option:ring-ring/50",
                active ? "bg-card" : "bg-transparent group-hover/option:bg-card/60",
              )}
            >
              {option.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

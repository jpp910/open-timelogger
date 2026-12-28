"use client";

import * as React from "react";
import { cn } from "cn";
import { Switch as SwitchPrimitive } from "radix-ui";

// Switch: 40 × 24 px (48 × 44 to press), 18 px knob in card; on in primary, off in input. Changes in 120 ms
// (duration-fast).
function Switch({ className, ...props }: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "peer relative inline-flex after:absolute after:-inset-x-1 after:-inset-y-2.5 h-6 w-10 shrink-0 items-center rounded-full transition-colors duration-(--duration-fast) ease-out outline-none focus-visible:ring-3 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-primary data-[state=unchecked]:bg-input",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="pointer-events-none block size-[18px] translate-x-[3px] rounded-full bg-card transition-transform duration-(--duration-fast) ease-out data-[state=checked]:translate-x-[19px]"
      />
    </SwitchPrimitive.Root>
  );
}

export { Switch };

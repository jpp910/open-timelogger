import { cn } from "cn";

// Muted blocks with a shine crossing them. Invisible for the first 300 ms (data that arrives
// quickly does not make the screen flicker). With "reduce motion" the shine stands still (global
// rule in globals.css).
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden="true"
      className={cn(
        "animate-skeleton rounded-md bg-[linear-gradient(90deg,var(--muted)_25%,var(--shine)_37%,var(--muted)_63%)] bg-size-[400%_100%]",
        className,
      )}
      {...props}
    />
  );
}

export { Skeleton };

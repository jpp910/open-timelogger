import { cn } from "@/lib/utils";

/** Logo: a clock in the primary square and the name in lower case, like the other open tools. */
export function AppLogo({
  size = "bar",
  className,
}: {
  size?: "auth" | "bar";
  className?: string;
}) {
  const px = size === "auth" ? 32 : 28;
  return (
    <span className={cn("inline-flex items-center gap-2.5 whitespace-nowrap", className)}>
      <svg aria-hidden width={px} height={px} viewBox="0 0 28 28" className="shrink-0">
        <rect width="28" height="28" rx="7" className="fill-primary" />
        <g
          fill="none"
          className="stroke-primary-foreground"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="14" cy="14" r="7.5" />
          <path d="M14 10v4l3 2" />
        </g>
      </svg>
      <span
        className={cn(
          "font-semibold tracking-[-0.01em]",
          size === "auth" ? "text-2xl" : "text-base",
        )}
      >
        time logger
      </span>
    </span>
  );
}

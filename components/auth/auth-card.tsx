import { CircleAlert, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { AppPathname } from "@/i18n/routing";
import { cn } from "@/lib/utils";

// Shared pieces of the sign-in screens (sign in, code, new password and recovery).

/** Card: 380 px, 32 px inner margin, outline, no shadow. */
export function AuthCard({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex w-full max-w-[380px] flex-col gap-5 rounded-lg border bg-card p-8",
        className,
      )}
      {...props}
    />
  );
}

export function AuthTitle({ className, ...props }: React.ComponentProps<"h1">) {
  return <h1 className={cn("text-xl font-semibold", className)} {...props} />;
}

/** Form error message: colour and icon together, announced by screen readers. */
export function FormError({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} />
      <span>{children}</span>
    </p>
  );
}

/**
 * Primary button that waits for the server: 16 px spinner on the left, progress label, and
 * disabled until done, without changing width.
 */
export function SubmitButton({
  pending,
  pendingLabel,
  children,
  className,
  ...props
}: React.ComponentProps<typeof Button> & { pending: boolean; pendingLabel: string }) {
  return (
    <Button
      type="submit"
      disabled={pending || props.disabled}
      aria-busy={pending}
      className={cn("h-11 w-full text-[15px]", className)}
      {...props}
    >
      {/* Both labels occupy the same cell, so the width does not change when it switches to
          "Submitting…" (16 px spinner on the left). */}
      <span className="grid">
        <span
          className={cn(
            "col-start-1 row-start-1 inline-flex items-center justify-center gap-2",
            pending && "invisible",
          )}
        >
          {children}
        </span>
        <span
          aria-hidden={!pending}
          className={cn(
            "col-start-1 row-start-1 inline-flex items-center justify-center gap-2",
            !pending && "invisible",
          )}
        >
          <LoaderCircle aria-hidden className="size-4 animate-spin" strokeWidth={1.5} />
          {pendingLabel}
        </span>
      </span>
    </Button>
  );
}

/** A card that only says something and leads on (password set, invitation no longer valid). */
export function AuthMessage({
  title,
  description,
  cta,
}: {
  title: string;
  description: string;
  cta?: { href: AppPathname; label: string };
}) {
  return (
    <AuthCard>
      <div className="flex flex-col gap-1" role="status">
        <AuthTitle>{title}</AuthTitle>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {cta && (
        <Button asChild className="h-11 w-full text-[15px]">
          <Link href={cta.href}>{cta.label}</Link>
        </Button>
      )}
    </AuthCard>
  );
}

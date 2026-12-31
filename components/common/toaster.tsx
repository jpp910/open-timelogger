"use client";

import { CircleAlert, CircleCheck, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast, Toaster as SonnerToaster } from "sonner";
import { cn } from "@/lib/utils";

function ToastCard({
  id,
  kind,
  text,
}: {
  id: string | number;
  kind: "done" | "error";
  text: string;
}) {
  const t = useTranslations("Toasts");
  const Icon = kind === "done" ? CircleCheck : CircleAlert;
  return (
    <div
      data-kind={kind}
      className="flex w-(--width) max-w-[calc(100vw-2rem)] items-start gap-3 rounded-lg border bg-card py-3.5 pr-3.5 pl-4 font-sans text-sm shadow-float"
    >
      <Icon
        aria-hidden
        className={cn(
          "mt-px size-[18px] shrink-0",
          kind === "done" ? "text-success" : "text-destructive",
        )}
        strokeWidth={1.5}
      />
      <div className="min-w-0 flex-1 font-medium">{text}</div>
      <button
        type="button"
        aria-label={t("close")}
        onClick={() => toast.dismiss(id)}
        className="pointer-events-auto -m-1.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/30"
      >
        <X aria-hidden className="size-3.5" strokeWidth={1.5} />
      </button>
    </div>
  );
}

/** A short notice. The text arrives translated. */
export function notify(kind: "done" | "error", text: string) {
  toast.custom((id) => <ToastCard id={id} kind={kind} text={text} />);
}

/**
 * Clicks go through a notice to what is under it: on a phone it lands on top of buttons, and with
 * the finger or the mouse there it would never leave. Only its close button takes them.
 */
export function Toaster() {
  const t = useTranslations("Toasts");
  return (
    <SonnerToaster
      position="bottom-right"
      visibleToasts={2}
      duration={4500}
      gap={8}
      toastOptions={{ className: "pointer-events-none" }}
      // Above the tabs, which on a phone sit at the bottom of the screen.
      offset={{ right: 24, bottom: "calc(24px + var(--tab-bar))" }}
      mobileOffset={{ left: 16, right: 16, bottom: "calc(16px + var(--tab-bar))" }}
      containerAriaLabel={t("region")}
      style={{ "--width": "360px" } as React.CSSProperties}
    />
  );
}

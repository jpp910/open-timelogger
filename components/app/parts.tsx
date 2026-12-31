"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { FormError } from "@/components/auth/auth-card";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import type { Project, ProjectColor } from "@/core/types";
import { cn } from "@/lib/utils";
import { useApp } from "./provider";

// Small pieces shared by the screens.

/** Button of what cannot be undone. */
const RED = "bg-destructive text-white hover:bg-destructive/85";

export const colorOf = (color: ProjectColor) => `var(--project-${color})`;

export function Card({ className, ...props }: React.ComponentProps<"section">) {
  return <section className={cn("rounded-lg border bg-card shadow-card", className)} {...props} />;
}

export function Screen({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <main
      id="content"
      className="mx-auto flex w-full max-w-[1120px] flex-col gap-4 px-(--page-margin) pt-5 pb-16 max-md:pb-[calc(var(--tab-bar)+24px)] md:pt-8"
    >
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-3">
        <h1 className="text-display">{title}</h1>
        {action}
      </div>
      {children}
    </main>
  );
}

/** Coloured square of a project; striped when not billable. */
export function Swatch({
  color,
  striped,
  className,
}: {
  color: ProjectColor;
  striped?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn("inline-block size-2.5 shrink-0 rounded-[3px]", className)}
      style={{
        background: striped
          ? `repeating-linear-gradient(45deg, ${colorOf(color)} 0 2px, color-mix(in srgb, ${colorOf(color)} 40%, white) 2px 4px)`
          : colorOf(color),
      }}
    />
  );
}

export function Tag({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "rounded-sm bg-muted px-1.5 py-0.5 text-xs whitespace-nowrap text-muted-foreground",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Figure({
  label,
  value,
  note,
  big,
}: {
  label: string;
  value: React.ReactNode;
  /** The same in other words, small and under it. */
  note?: React.ReactNode;
  big?: boolean;
}) {
  return (
    <Card className={cn("px-4 py-3.5", big && "max-md:col-span-2")}>
      <div className="text-muted-foreground">{label}</div>
      <div
        className={cn(
          "font-mono font-medium whitespace-nowrap tabular-nums",
          big ? "text-[28px] leading-10" : "text-[20px] leading-8 md:text-[22px]",
        )}
      >
        {value}
      </div>
      {note && <Num className="text-xs text-muted-foreground">{note}</Num>}
    </Card>
  );
}

export const Num = ({ className, ...props }: React.ComponentProps<"span">) => (
  <span
    className={cn("font-mono font-medium whitespace-nowrap tabular-nums", className)}
    {...props}
  />
);

export function Loading({ rows = 3 }: { rows?: number }) {
  return (
    <div aria-busy className="flex flex-col gap-3">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-16 rounded-lg" />
      ))}
    </div>
  );
}

export function LoadFailed({ retry }: { retry: () => void }) {
  const t = useTranslations("Common");
  return (
    <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
      <p role="alert">{t("loadFailed")}</p>
      <Button variant="outline" className="h-11 px-5" onClick={retry}>
        {t("retry")}
      </Button>
    </Card>
  );
}

export function Field({
  label,
  help,
  error,
  className,
  children,
}: {
  label: string;
  help?: string;
  error?: string | null;
  className?: string;
  children: (props: {
    id: string;
    "aria-describedby"?: string;
    "aria-invalid"?: boolean;
  }) => React.ReactNode;
}) {
  const id = useId();
  const note = error ?? help;
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      {children({
        id,
        "aria-describedby": note ? `${id}-note` : undefined,
        "aria-invalid": error ? true : undefined,
      })}
      {note && (
        <p
          id={`${id}-note`}
          className={cn("text-xs", error ? "text-destructive" : "text-muted-foreground")}
        >
          {note}
        </p>
      )}
    </div>
  );
}

export function SwitchField({
  label,
  help,
  checked,
  onChange,
}: {
  label: string;
  help?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="flex flex-col gap-1">
        <Label htmlFor={id}>{label}</Label>
        {help && (
          <p id={`${id}-help`} className="text-xs text-muted-foreground">
            {help}
          </p>
        )}
      </div>
      <Switch
        id={id}
        checked={checked}
        onCheckedChange={onChange}
        aria-describedby={help ? `${id}-help` : undefined}
      />
    </div>
  );
}

/** Choice of project: the open ones, plus the current one if it is archived. */
export function ProjectSelect({
  value,
  onChange,
  placeholder,
  all,
  className,
  ...props
}: {
  value: string;
  onChange: (id: string) => void;
  placeholder?: string;
  /** Archived ones too. */
  all?: boolean;
  className?: string;
  id?: string;
  "aria-label"?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
  disabled?: boolean;
}) {
  const { base } = useApp();
  const list = base.projects.filter((p) => all || !p.archived || p.id === value);
  return (
    <Select value={value} onValueChange={onChange} disabled={props.disabled}>
      <SelectTrigger {...props} className={cn("h-11! w-full min-w-0", className)}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent position="popper" className="max-w-(--radix-select-trigger-width)">
        {list.map((p) => (
          <SelectItem key={p.id} value={p.id} className="h-11">
            <ProjectName project={p} />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function ProjectName({ project, className }: { project: Project; className?: string }) {
  return (
    <span className={cn("flex min-w-0 items-center gap-2", className)}>
      <Swatch color={project.color} striped={!project.billable} />
      <span className="truncate">{project.name}</span>
      <Num className="text-xs text-muted-foreground">{project.code}</Num>
    </span>
  );
}

/** Panel with a form. On the phone it fills the width and scrolls inside. */
export function FormDialog({
  title,
  open,
  onClose,
  onSubmit,
  error,
  submitLabel,
  extra,
  description,
  destructive,
  children,
}: {
  title: string;
  open: boolean;
  onClose: () => void;
  onSubmit: () => Promise<void>;
  error?: string | null;
  submitLabel?: string;
  /** Next to the buttons (delete). */
  extra?: React.ReactNode;
  description?: string;
  destructive?: boolean;
  children: React.ReactNode;
}) {
  const t = useTranslations("Common");
  const [pending, setPending] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(value) => !value && !pending && onClose()}>
      <DialogContent
        closeLabel={t("close")}
        {...(!description && { "aria-describedby": undefined })}
        className="max-h-[calc(100dvh-2rem)] gap-5 overflow-y-auto p-5 sm:max-w-lg sm:p-6"
      >
        <DialogTitle className="pr-10 text-xl leading-7 font-semibold">{title}</DialogTitle>
        {description && <DialogDescription>{description}</DialogDescription>}
        <form
          noValidate
          className="flex flex-col gap-5"
          onSubmit={async (event) => {
            event.preventDefault();
            // Radix keeps React's tree: without this, a form inside another one submits both.
            event.stopPropagation();
            if (pending) return;
            setPending(true);
            await onSubmit().finally(() => setPending(false));
          }}
        >
          {children}
          {error && <FormError>{error}</FormError>}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {extra && <div className="mr-auto">{extra}</div>}
            <Button
              type="button"
              variant="outline"
              className="h-11 px-5"
              onClick={onClose}
              disabled={pending}
            >
              {t("cancel")}
            </Button>
            <Button
              type="submit"
              className={cn("h-11", destructive && RED)}
              disabled={pending}
              aria-busy={pending}
            >
              {pending ? t("saving") : (submitLabel ?? t("save"))}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Asks before something that cannot be undone, or that closes something. */
export function Confirm({
  open,
  onClose,
  title,
  text,
  action,
  cancel,
  destructive,
  onConfirm,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  text: string;
  action: string;
  cancel?: string;
  destructive?: boolean;
  onConfirm: () => Promise<unknown>;
  children?: React.ReactNode;
}) {
  const t = useTranslations("Common");
  const [pending, setPending] = useState(false);
  return (
    <AlertDialog open={open} onOpenChange={(value) => !value && !pending && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{text}</AlertDialogDescription>
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter>
          <AlertDialogCancel className="h-11 px-5" disabled={pending}>
            {cancel ?? t("cancel")}
          </AlertDialogCancel>
          <Button
            className={cn("h-11", destructive && RED)}
            disabled={pending}
            onClick={async () => {
              setPending(true);
              await onConfirm().finally(() => setPending(false));
            }}
          >
            {action}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

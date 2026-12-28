"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Play, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { local } from "@/core/dates";
import { clock } from "@/lib/format/hours";
import { Card, Confirm, Field, ProjectSelect, SwitchField } from "./parts";
import { useApp, useFormat } from "./provider";
import { useRunningTimer } from "./running-timer";

/** Seconds counted so far. Always from the saved start: closing the page loses nothing. */
export function useElapsed() {
  const { base, now } = useApp();
  const started = base.timer?.startedAt;
  const [seconds, setSeconds] = useState<number | null>(null);
  useEffect(() => {
    if (!started) return;
    const tick = () => setSeconds(Math.max(0, Math.floor((now() - Date.parse(started)) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [started, now]);
  return started ? seconds : null;
}

export function TimerCard({ lastProjectId }: { lastProjectId?: string }) {
  const { base } = useApp();
  // A new timer starts with clean fields; a running one shows its own.
  return base.timer ? (
    <Running key={base.timer.startedAt} />
  ) : (
    <Stopped key="stopped" lastProjectId={lastProjectId} />
  );
}

function Stopped({ lastProjectId = "" }: { lastProjectId?: string }) {
  const t = useTranslations("Hours");
  const common = useTranslations("Common");
  const app = useApp();
  const open = app.base.projects.filter((p) => !p.archived);
  const [chosen, setChosen] = useState("");
  const [description, setDescription] = useState("");
  const [billable, setBillable] = useState<boolean | null>(null);
  const [checked, setChecked] = useState(false);
  const [pending, setPending] = useState(false);
  const last =
    open.find((p) => p.id === lastProjectId) ?? (open.length === 1 ? open[0] : undefined);
  const projectId = chosen || last?.id || "";
  const isBillable = billable ?? app.project(projectId)?.billable ?? true;

  const start = async () => {
    setChecked(true);
    if (!projectId || pending) return;
    setPending(true);
    await app.act({ type: "timer.start", projectId, description, billable: isBillable });
    setPending(false);
  };

  return (
    <Card className="p-4 md:p-6">
      <form
        noValidate
        className="grid gap-4 md:grid-cols-[2fr_1.4fr_auto] md:items-start"
        onSubmit={(event) => {
          event.preventDefault();
          void start();
        }}
      >
        <Field label={t("what")}>
          {(props) => (
            <Input
              {...props}
              className="h-11"
              maxLength={500}
              placeholder={t("whatPlaceholder")}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          )}
        </Field>
        <Field label={t("project")} error={checked && !projectId ? common("required") : null}>
          {(props) => (
            <ProjectSelect
              {...props}
              value={projectId}
              placeholder={t("chooseProject")}
              onChange={(id) => {
                setChosen(id);
                setBillable(null);
              }}
            />
          )}
        </Field>
        <div className="md:order-last md:col-span-2 md:w-48">
          <SwitchField label={t("billable")} checked={isBillable} onChange={setBillable} />
        </div>
        <Button
          type="submit"
          className="h-12 gap-2 text-[15px] md:mt-[26px] md:h-11"
          disabled={pending}
        >
          <Play aria-hidden className="size-4 fill-current" />
          {t("start")}
        </Button>
      </form>
    </Card>
  );
}

function Running() {
  const t = useTranslations("Hours");
  const app = useApp();
  const format = useFormat();
  const { timer: shown, edit, save, stop, discard, ending } = useRunningTimer();
  const seconds = useElapsed();
  const timer = shown!;
  const [discarding, setDiscarding] = useState(false);
  const start = local(timer.startedAt, timer.timeZone);

  return (
    <Card className="p-4 md:p-6">
      <div className="grid gap-4 md:grid-cols-[1fr_auto] md:items-center">
        <div className="flex flex-col gap-1">
          <p className="flex items-center gap-2 text-muted-foreground">
            <span
              aria-hidden
              className="size-2 rounded-full bg-success motion-safe:animate-pulse"
            />
            {start.day === app.day
              ? t("running", { time: start.time })
              : t("runningDay", { day: format.day(start.day), time: start.time })}
          </p>
          <p
            role="timer"
            aria-live="off"
            className="font-mono text-[46px] leading-[54px] font-medium tracking-[-0.02em] tabular-nums"
          >
            {seconds === null ? "\u00a0" : clock(seconds)}
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            className="h-12 flex-1 gap-2 text-[15px] md:min-w-40"
            disabled={ending}
            onClick={() => void stop(seconds)}
          >
            <Square aria-hidden className="size-3.5 fill-current" />
            {t("stop")}
          </Button>
          <Button
            variant="outline"
            className="h-12 px-5"
            disabled={ending}
            onClick={() => setDiscarding(true)}
          >
            {t("discard")}
          </Button>
        </div>
      </div>
      <fieldset
        disabled={ending}
        className="mt-4 grid min-w-0 gap-4 border-t pt-4 md:grid-cols-[2fr_1.4fr_auto] md:items-start"
      >
        <Field label={t("what")}>
          {(props) => (
            <Input
              {...props}
              className="h-11"
              maxLength={500}
              placeholder={t("whatPlaceholder")}
              value={timer.description}
              onChange={(e) => edit({ description: e.target.value })}
              onBlur={() => void save()}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            />
          )}
        </Field>
        <Field label={t("project")}>
          {(props) => (
            <ProjectSelect
              {...props}
              value={timer.projectId}
              onChange={(projectId) => {
                edit({ projectId, billable: app.project(projectId)?.billable ?? true });
                void save();
              }}
            />
          )}
        </Field>
        <div className="md:mt-7 md:w-36">
          <SwitchField
            label={t("billable")}
            checked={timer.billable}
            onChange={(billable) => {
              edit({ billable });
              void save();
            }}
          />
        </div>
      </fieldset>
      <Confirm
        open={discarding}
        onClose={() => setDiscarding(false)}
        title={t("discardTitle")}
        text={t("discardText")}
        action={t("discard")}
        cancel={t("keep")}
        destructive
        onConfirm={async () => {
          await discard();
          setDiscarding(false);
        }}
      />
    </Card>
  );
}

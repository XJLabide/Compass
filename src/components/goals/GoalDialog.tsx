"use client";

import { Trash2 } from "lucide-react";

import MilestoneList from "@/components/goals/MilestoneList";
import { InlineError } from "@/components/ui/Card";
import { SelectField } from "@/components/ui/Field";
import PageDialog, { PageDialogBody } from "@/components/ui/PageDialog";
import type { GoalDoc, GoalMetric, GoalState, GoalStatus } from "@/lib/db/types";
import {
  areaName,
  goalMetrics,
  metricOnTrack,
  metricProgress,
  STATE_LABELS,
  STATUS_LABELS,
  targetLabel,
} from "@/lib/goals/goals";
import type { MetricSnapshot } from "@/lib/goals/useMetricSnapshot";
import { longDate, timeLeftLabel } from "@/lib/today/dates";
import type { GoalRow } from "@/lib/today/priorities";
import { QUIET_BUTTON_CLASS } from "@/lib/ui/heroStyles";

export type GoalPatch = Partial<Pick<GoalDoc, "status" | "state" | "milestones">>;

/** Everything about one goal. Each change is saved as it is made. */
export default function GoalDialog({
  goal,
  open,
  today,
  snapshot,
  busy,
  error,
  onChange,
  onDelete,
  onClose,
}: {
  /** Kept while the dialog closes. */
  goal: GoalRow | null;
  open: boolean;
  today: string;
  snapshot: MetricSnapshot;
  busy: boolean;
  error: string | null;
  /** Resolves to false when it could not be saved. */
  onChange: (goal: GoalRow, patch: GoalPatch) => Promise<boolean>;
  onDelete: (goal: GoalRow) => void;
  onClose: () => void;
}) {
  if (!goal) return null;
  const { data } = goal;
  const metrics = goalMetrics(data);
  const { deadlineLocalDate: deadline } = data;
  return (
    <PageDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={data.title}
      description={
        deadline
          ? `${areaName(data.area)}. Deadline ${longDate(deadline)}${
              data.state === "completed" ? "" : `, ${timeLeftLabel(deadline, today)}`
            }.`
          : areaName(data.area)
      }
    >
      <PageDialogBody>
        <div className="space-y-5 pt-1">
          {data.note ? (
            <p className="whitespace-pre-wrap break-words text-sm text-neutral-300">{data.note}</p>
          ) : null}
          {metrics.length > 0 ? (
            <ul aria-label="Numbers" className="divide-y divide-white/10">
              {metrics.map((metric) => (
                <MetricLine key={metric.id} metric={metric} snapshot={snapshot} />
              ))}
            </ul>
          ) : null}
          <MilestoneList
            milestones={data.milestones ?? []}
            today={today}
            busy={busy}
            onSave={(milestones) => onChange(goal, { milestones })}
          />
          <div className="grid grid-cols-2 gap-3">
            <SelectField
              id="goal-status"
              label="How it is going"
              value={data.status}
              disabled={busy}
              onChange={(event) =>
                void onChange(goal, { status: event.target.value as GoalStatus })
              }
            >
              {Object.entries(STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </SelectField>
            <SelectField
              id="goal-state"
              label="When"
              value={data.state}
              disabled={busy}
              onChange={(event) =>
                void onChange(goal, { state: event.target.value as GoalState })
              }
            >
              {Object.entries(STATE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </SelectField>
          </div>
          <InlineError>{error}</InlineError>
          <button type="button" onClick={() => onDelete(goal)} className={QUIET_BUTTON_CLASS}>
            <Trash2 aria-hidden="true" className="h-4 w-4" />
            Delete goal
          </button>
        </div>
      </PageDialogBody>
    </PageDialog>
  );
}

function MetricLine({ metric, snapshot }: { metric: GoalMetric; snapshot: MetricSnapshot }) {
  const progress = metricProgress(metric, snapshot);
  const current = snapshot[metric.source];
  const isMeasured = metric.source !== "manual" && metric.source !== "budget_spend";
  const onTrack = typeof current === "number" && metricOnTrack(metric, current);
  return (
    <li className="py-2.5 text-sm">
      <p className="flex justify-between gap-3">
        <span className="text-neutral-100">{metric.label}</span>
        <span className="text-right tabular-nums text-neutral-400">
          Target {targetLabel(metric)}
        </span>
      </p>
      {isMeasured ? (
        <p
          className={
            progress ? (onTrack ? "text-emerald-300" : "text-amber-200") : "text-neutral-400"
          }
        >
          {progress
            ? `${onTrack ? "Reached" : "Not there yet"}: ${progress.value} ${
                metric.direction === "at_least" && metric.source !== "routine_completion"
                  ? progress.rest
                  : progress.rest.split(",")[0]
              }`
            : "Nothing logged for it this week"}
        </p>
      ) : null}
    </li>
  );
}

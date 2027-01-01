"use client";

import { useRef, useState, type FormEvent } from "react";
import { addDoc, serverTimestamp } from "firebase/firestore";
import { Check } from "lucide-react";
import clsx from "clsx";

import { InlineError } from "@/components/ui/Card";
import { FIELD_LABEL_CLASS, SelectField, TextField } from "@/components/ui/Field";
import PageDialog, { PageDialogBody, PageDialogFooter } from "@/components/ui/PageDialog";
import { goalsPath } from "@/lib/db/paths";
import type { GoalDoc, GoalLifeArea, GoalMetricSource } from "@/lib/db/types";
import { waitForWriteAcknowledgement } from "@/lib/db/writeAck";
import {
  areaName,
  GOAL_TITLE_MAX_LENGTH,
  LIFE_AREAS,
  makeId,
  metricFromForm,
  parseTarget,
  SOURCE_OPTIONS,
  targetLabel,
} from "@/lib/goals/goals";
import { goalIdeas, type DailyTargets, type GoalIdea } from "@/lib/goals/ideas";
import { longDate } from "@/lib/today/dates";
import { CARD_BUTTON_CLASS, QUIET_BUTTON_CLASS, SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";

const STEPS = ["Area", "Goal", "Main number", "Second number", "Finish"] as const;
const LAST_STEP = STEPS.length - 1;
/** Long enough that a double tap on the last Next cannot also create the goal. */
const STEP_LOCK_MS = 350;

/** What is already known when the form opens. */
export interface GoalStart {
  title?: string;
  area?: GoalLifeArea;
  metric?: GoalIdea["metric"];
}

export default function NewGoalDialog({
  open,
  uid,
  start,
  targets,
  existingCount,
  onClose,
}: {
  open: boolean;
  uid: string;
  start: GoalStart;
  /** For ideas that follow a number the user has already chosen. */
  targets: DailyTargets;
  existingCount: number;
  onClose: () => void;
}) {
  // The area is asked first, unless the button that opened this was in one.
  const [step, setStep] = useState(0);
  const [openedWith, setOpenedWith] = useState<GoalStart | null>(null);
  if (open && openedWith !== start) {
    setOpenedWith(start);
    setStep(start.area ? 1 : 0);
  }
  return (
    <PageDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title="New goal"
      description={`Step ${step + 1} of ${STEPS.length}: ${STEPS[step]}`}
    >
      <GoalForm
        uid={uid}
        start={start}
        targets={targets}
        existingCount={existingCount}
        step={step}
        onStep={setStep}
        onClose={onClose}
      />
    </PageDialog>
  );
}

function GoalForm({
  uid,
  start,
  targets,
  existingCount,
  step,
  onStep,
  onClose,
}: {
  uid: string;
  start: GoalStart;
  targets: DailyTargets;
  existingCount: number;
  step: number;
  onStep: (step: number) => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(start.title ?? "");
  const [area, setArea] = useState<GoalLifeArea>(start.area ?? "fitness");
  const [deadline, setDeadline] = useState("");
  const [primarySource, setPrimarySource] = useState<GoalMetricSource>(
    start.metric?.source ?? "manual",
  );
  const [primaryTarget, setPrimaryTarget] = useState(start.metric?.target?.toString() ?? "");
  const [supportSource, setSupportSource] = useState<GoalMetricSource>("workouts_per_week");
  const [supportTarget, setSupportTarget] = useState("");
  const [milestone, setMilestone] = useState("");
  const [milestoneDate, setMilestoneDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastStepAt = useRef(0);

  const cleanTitle = title.trim();
  const primaryNumber = parseTarget(primaryTarget);
  const supportNumber = parseTarget(supportTarget);
  const targetProblem =
    (step === 2 && primaryTarget.trim() !== "" && primaryNumber === null) ||
    (step === 3 && supportTarget.trim() !== "" && supportNumber === null);

  const applyIdea = ({ title: ideaTitle, metric }: GoalIdea) => {
    setError(null);
    setTitle(ideaTitle);
    setPrimarySource(metric?.source ?? "manual");
    setPrimaryTarget(metric?.target?.toString() ?? "");
  };

  const goTo = (next: number) => {
    lastStepAt.current = Date.now();
    setError(null);
    onStep(next);
  };

  async function createGoal() {
    if (!cleanTitle || saving) return;
    const milestoneTitle = milestone.trim();
    setSaving(true);
    setError(null);
    const write = addDoc(goalsPath(uid), {
      title: cleanTitle,
      area,
      state: "active",
      status: "needs_data",
      priorityRank: existingCount,
      ...(deadline ? { deadlineLocalDate: deadline } : {}),
      ...(primaryNumber !== null
        ? { primaryMetric: metricFromForm(primarySource, primaryNumber) }
        : {}),
      supportingMetrics:
        supportNumber !== null ? [metricFromForm(supportSource, supportNumber)] : [],
      milestones: milestoneTitle
        ? [
            {
              id: makeId(),
              title: milestoneTitle,
              done: false,
              ...(milestoneDate ? { dueDate: milestoneDate } : {}),
            },
          ]
        : [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    } as unknown as GoalDoc);
    write.catch((err) => console.error("Creating the goal failed", err));
    try {
      await waitForWriteAcknowledgement(write);
      onClose();
    } catch {
      setError("Couldn't create that goal. Try again.");
      setSaving(false);
    }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (step === 1 && !cleanTitle) {
      setError("Type your goal first.");
    } else if (targetProblem) {
      setError("Use a plain number, such as 70 or 7.5.");
    } else if (step < LAST_STEP) {
      goTo(step + 1);
    } else if (Date.now() - lastStepAt.current >= STEP_LOCK_MS) {
      void createGoal();
    }
  };

  const review: [label: string, value: string][] = [
    ["Goal", cleanTitle],
    ["Area", areaName(area)],
    ["Deadline", deadline ? longDate(deadline) : "None"],
    ...(primaryNumber !== null
      ? [describeMetric(primarySource, primaryNumber)]
      : []),
    ...(supportNumber !== null
      ? [describeMetric(supportSource, supportNumber)]
      : []),
  ];

  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
      <div aria-hidden="true" className="mx-4 mb-4 grid grid-cols-5 gap-1 sm:mx-6">
        {STEPS.map((name, index) => (
          <span
            key={name}
            className={clsx("h-1 rounded-full", index <= step ? "bg-accent" : "bg-[#343438]")}
          />
        ))}
      </div>
      <PageDialogBody>
        {step === 0 ? (
          <div role="group" aria-label="Life area" className="space-y-2 pt-1">
            {LIFE_AREAS.map(({ id, name, description }) => {
              const isSelected = id === area;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setArea(id)}
                  className={clsx(
                    "flex min-h-14 w-full items-center gap-3 rounded-xl px-4 py-2 text-left text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-white",
                    isSelected
                      ? "bg-accent text-neutral-950"
                      : "bg-[#303034] text-neutral-100 hover:bg-[#3a3a3f]",
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{name}</span>
                    <span className={isSelected ? undefined : "text-neutral-300"}>
                      {description}
                    </span>
                  </span>
                  {isSelected ? <Check aria-hidden="true" className="h-5 w-5 shrink-0" /> : null}
                </button>
              );
            })}
          </div>
        ) : null}

        {step === 1 ? (
          <div className="space-y-4 pt-1">
            <TextField
              id="goal-title"
              label="Goal"
              required
              autoFocus
              maxLength={GOAL_TITLE_MAX_LENGTH}
              placeholder="e.g. Finish the course"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
            <TextField
              id="goal-deadline"
              label="Deadline, optional"
              type="date"
              value={deadline}
              onChange={(event) => setDeadline(event.target.value)}
              className="cashflow-date-input [color-scheme:dark]"
            />
            {cleanTitle ? null : (
              <div role="group" aria-label="Or pick one" className="space-y-2">
                <p aria-hidden="true" className={FIELD_LABEL_CLASS}>
                  Or pick one
                </p>
                <div className="flex flex-wrap gap-2">
                  {goalIdeas(area, targets).map((idea) => (
                    <button
                      key={idea.title}
                      type="button"
                      onClick={() => applyIdea(idea)}
                      className={CARD_BUTTON_CLASS}
                    >
                      {idea.title}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : null}

        {step === 2 ? (
          <MetricStep
            id="primary-metric"
            note="The number that tells you the goal is working. Leave the target blank if there is none."
            source={primarySource}
            target={primaryTarget}
            onSource={setPrimarySource}
            onTarget={setPrimaryTarget}
          />
        ) : null}

        {step === 3 ? (
          <MetricStep
            id="supporting-metric"
            note="Something you do often that helps. Leave the target blank to skip this."
            source={supportSource}
            target={supportTarget}
            onSource={setSupportSource}
            onTarget={setSupportTarget}
          />
        ) : null}

        {step === LAST_STEP ? (
          <div className="space-y-5 pt-1">
            <TextField
              id="goal-milestone"
              label="First milestone, optional"
              maxLength={GOAL_TITLE_MAX_LENGTH}
              placeholder="e.g. Finish module 1"
              value={milestone}
              onChange={(event) => setMilestone(event.target.value)}
            />
            {milestone.trim() ? (
              <TextField
                id="goal-milestone-date"
                label="Milestone date, optional"
                type="date"
                value={milestoneDate}
                onChange={(event) => setMilestoneDate(event.target.value)}
                className="cashflow-date-input [color-scheme:dark]"
              />
            ) : null}
            <dl aria-label="Review" className="divide-y divide-white/10 text-sm">
              {review.map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4 py-2.5">
                  <dt className="shrink-0 text-neutral-400">{label}</dt>
                  <dd className="min-w-0 break-words text-right text-neutral-100">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        ) : null}
      </PageDialogBody>
      <PageDialogFooter>
        <div className="flex gap-2">
          {step > 0 ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => goTo(step - 1)}
              className={QUIET_BUTTON_CLASS}
            >
              Back
            </button>
          ) : null}
          <button
            type="submit"
            data-testid={step === LAST_STEP ? "create-goal-submit" : undefined}
            disabled={saving}
            className={`${SUBMIT_BUTTON_CLASS} flex-1`}
          >
            {step < LAST_STEP ? "Next" : saving ? "Creating..." : "Create goal"}
          </button>
        </div>
        <InlineError>{error}</InlineError>
      </PageDialogFooter>
    </form>
  );
}

function describeMetric(source: GoalMetricSource, target: number): [string, string] {
  const metric = metricFromForm(source, target);
  const value = targetLabel(metric);
  return [metric.label, value.charAt(0).toUpperCase() + value.slice(1)];
}

function MetricStep({
  id,
  note,
  source,
  target,
  onSource,
  onTarget,
}: {
  id: string;
  note: string;
  source: GoalMetricSource;
  target: string;
  onSource: (source: GoalMetricSource) => void;
  onTarget: (target: string) => void;
}) {
  const unit = SOURCE_OPTIONS.find((option) => option.value === source)?.unit;
  return (
    <div className="space-y-4 pt-1">
      <p className="text-sm text-neutral-300">{note}</p>
      <SelectField
        id={`${id}-source`}
        label="What to measure"
        value={source}
        onChange={(event) => onSource(event.target.value as GoalMetricSource)}
      >
        {SOURCE_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </SelectField>
      <TextField
        id={`${id}-target`}
        label="Target, optional"
        unit={unit}
        inputMode="decimal"
        value={target}
        onChange={(event) => onTarget(event.target.value)}
        className="tabular-nums"
      />
      {source === "manual" || source === "budget_spend" ? (
        <p className="text-sm text-neutral-400">
          Compass shows this target but doesn&apos;t measure it for you.
        </p>
      ) : null}
    </div>
  );
}

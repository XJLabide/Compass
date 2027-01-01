"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import {
  deleteDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from "firebase/firestore";
import { Plus } from "lucide-react";
import clsx from "clsx";

import AddToToday from "@/components/goals/AddToToday";
import GoalDialog, { type GoalPatch } from "@/components/goals/GoalDialog";
import { MilestoneDate } from "@/components/goals/MilestoneList";
import NewGoalDialog, { type GoalStart } from "@/components/goals/NewGoalDialog";
import Block, { BLOCK_STATEMENT_CLASS } from "@/components/ui/Block";
import Card, { CARD_LINK_CLASS, CardSkeleton, InlineError } from "@/components/ui/Card";
import CheckRow from "@/components/ui/CheckRow";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import DetailRow from "@/components/ui/DetailRow";
import { BLOCK_FIELD_CLASS } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { useUserData } from "@/lib/data/UserDataProvider";
import { useActiveDay } from "@/lib/day/ActiveDayProvider";
import { goalPath, goalsPath } from "@/lib/db/paths";
import type { GoalStatus } from "@/lib/db/types";
import {
  areaName,
  GOAL_TITLE_MAX_LENGTH,
  goalProgress,
  LIFE_AREAS,
  STATUS_LABELS,
  toggleMilestone,
} from "@/lib/goals/goals";
import { goalIdeas } from "@/lib/goals/ideas";
import { useMetricSnapshot, type MetricSnapshot } from "@/lib/goals/useMetricSnapshot";
import { timeLeftLabel } from "@/lib/today/dates";
import { goalNextStep, urgentGoals, type GoalRow } from "@/lib/today/priorities";
import { BLUE_PRIMARY_BUTTON_CLASS, CARD_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import { useGuardedAction } from "@/lib/ui/useGuardedAction";

const HOW_IT_WORKS = [
  ["Milestones", "Tick them off as you go"],
  ["Weekly numbers", "Workouts, sleep, protein, steps and more"],
  ["Today", "Goals that are late or close suggest a next step"],
] as const;

/** Dated milestones listed on the page. */
const MAX_AHEAD = 5;

export default function GoalsPage() {
  const { uid, effectiveProfile } = useUserData();
  const { activeDate: today, hasActiveDay } = useActiveDay();
  const snapshot = useMetricSnapshot(uid, effectiveProfile?.timezone ?? "UTC");
  const [goals, setGoals] = useState<GoalRow[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [createStart, setCreateStart] = useState<GoalStart>({});
  const [openId, setOpenId] = useState<string | null>(null);
  // Kept while the goal's dialog closes.
  const [shownId, setShownId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<GoalRow | null>(null);
  const [changedId, setChangedId] = useState<string | null>(null);
  const change = useGuardedAction("Couldn't save that change. Try again.");
  const removal = useGuardedAction("Couldn't delete that goal. Try again.");

  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      query(goalsPath(uid), orderBy("priorityRank", "asc")),
      (snap) => {
        setGoals(snap.docs.map((doc) => ({ id: doc.id, data: doc.data() })));
        setLoadError(null);
      },
      (err) => {
        console.error("Goals failed to load", err);
        setLoadError("Couldn't load your goals. Reload the page to try again.");
      },
    );
  }, [uid]);

  if (!uid) return null;

  const header = <PageHeader title="Goals" className="pb-3" />;
  if (goals === null) {
    return (
      <div className="space-y-3">
        {header}
        {loadError ? (
          <InlineError>{loadError}</InlineError>
        ) : (
          <div role="status">
            <span className="sr-only">Loading goals</span>
            <CardSkeleton />
          </div>
        )}
      </div>
    );
  }

  const startGoal = (start: GoalStart = {}) => {
    setCreateStart({ ...start });
    setCreateOpen(true);
  };
  const openGoal = (id: string) => {
    setShownId(id);
    setOpenId(id);
  };
  const saveChange = (goal: GoalRow, patch: GoalPatch) => {
    setChangedId(goal.id);
    return change.run(goal.id, () =>
      updateDoc(goalPath(uid, goal.id), { ...patch, updatedAt: serverTimestamp() }),
    );
  };

  const active = goals.filter(({ data }) => data.state === "active");
  const finished = goals.filter(({ data }) => data.state === "completed");
  const main = urgentGoals(goals, today)[0] ?? active[0];
  const nextSteps = active.flatMap((goal) => {
    const milestone = goal.data.milestones?.find(({ done }) => !done);
    return milestone ? [{ goal, milestone }] : [];
  });
  const ahead = active
    .flatMap((goal) =>
      (goal.data.milestones ?? [])
        .filter(({ done, dueDate }) => !done && dueDate)
        .map((milestone) => ({ goal, milestone })),
    )
    .sort((a, b) => a.milestone.dueDate!.localeCompare(b.milestone.dueDate!));
  const targets = {
    calories: effectiveProfile?.calorieTargetKcal || undefined,
    protein: effectiveProfile?.proteinTargetG || undefined,
  };
  const howItWorks = (
    <Card id="how-goals-work" title="How goals stay on track">
      <ul className="divide-y divide-white/10 text-sm">
        {HOW_IT_WORKS.map(([title, detail]) => (
          <li key={title} className="py-2.5">
            <p className="font-medium text-neutral-100">{title}</p>
            <p className="text-neutral-400">{detail}</p>
          </li>
        ))}
      </ul>
    </Card>
  );
  const changeError = (id: string) => (changedId === id ? change.error : null);

  return (
    <div className="space-y-3">
      {header}
      <InlineError>{loadError}</InlineError>

      <div
        className={clsx(
          "grid gap-3",
          // With nothing beside it, the block spans the page.
          nextSteps.length > 0 && "lg:grid-cols-[minmax(0,1.18fr)_minmax(0,1fr)]",
        )}
      >
        {main ? (
          <MainGoalBlock
            goal={main}
            today={today}
            snapshot={snapshot}
            onNewGoal={() => startGoal()}
            todayAction={
              hasActiveDay ? <AddToToday uid={uid} goal={main} today={today} /> : null
            }
          />
        ) : (
          <FirstGoalBlock onStart={(title) => startGoal({ title })} />
        )}
        {nextSteps.length > 0 ? (
          <Card id="next-steps" title="Next steps">
            <ul className="divide-y divide-white/10">
              {nextSteps.map(({ goal, milestone }) => (
                <li key={goal.id} className="py-0.5">
                  <CheckRow
                    label={milestone.title}
                    checked={milestone.done}
                    busy={change.busy.has(goal.id)}
                    onToggle={() =>
                      void saveChange(goal, {
                        milestones: toggleMilestone(goal.data.milestones, milestone.id),
                      })
                    }
                    detail={
                      <span className="break-words">
                        {goal.data.title}
                        {goal.data.deadlineLocalDate
                          ? `, ${timeLeftLabel(goal.data.deadlineLocalDate, today)}`
                          : null}
                      </span>
                    }
                  />
                  <InlineError>{openId === null ? changeError(goal.id) : null}</InlineError>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </div>

      {goals.length === 0 ? (
        <>
          <h2 className="pt-3 text-xl font-semibold tracking-tight text-white">
            Or pick one to adjust
          </h2>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {LIFE_AREAS.map((area) => (
              <Card key={area.id} id={`ideas-${area.id}`} title={area.name}>
                <ul className="divide-y divide-white/10">
                  {goalIdeas(area.id, targets).map(({ title, metric }) => (
                    <li
                      key={title}
                      className="flex min-h-14 items-center justify-between gap-3 py-1.5 text-sm"
                    >
                      <span className="min-w-0 break-words text-neutral-100">{title}</span>
                      <button
                        type="button"
                        aria-label={`Use ${title}`}
                        onClick={() => startGoal({ title, area: area.id, metric })}
                        className={CARD_BUTTON_CLASS}
                      >
                        Use
                      </button>
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
            {howItWorks}
          </div>
        </>
      ) : (
        <>
          <h2 className="pt-3 text-xl font-semibold tracking-tight text-white">Life areas</h2>
          {/* One card with rows on phones. Wider, a card for each area, filling every row. */}
          <div className="divide-y divide-white/10 rounded-2xl bg-[#18181a] px-4 md:grid md:grid-cols-6 md:gap-3 md:divide-y-0 md:bg-transparent md:px-0 min-[1400px]:grid-cols-5">
            {LIFE_AREAS.map((area) => {
              const own = goals.filter(
                ({ data }) => data.area === area.id && data.state !== "completed",
              );
              // What is active comes before what is for later.
              own.sort(
                (a, b) => Number(a.data.state === "later") - Number(b.data.state === "later"),
              );
              return (
                <section
                  key={area.id}
                  aria-labelledby={`area-${area.id}`}
                  className="py-2 md:rounded-2xl md:col-span-3 md:bg-[#18181a] md:px-5 md:py-4 md:last:col-span-6 lg:col-span-2 lg:[&:nth-child(n+4)]:col-span-3 min-[1400px]:!col-span-1"
                >
                  <div className="flex min-h-11 items-center justify-between gap-3">
                    <h3 id={`area-${area.id}`} className="text-base font-semibold text-white">
                      {area.name}
                    </h3>
                    <Link
                      href={area.href}
                      aria-label={`Open ${area.name}`}
                      className={clsx(CARD_LINK_CLASS, "shrink-0")}
                    >
                      Open
                    </Link>
                  </div>
                  {own.length > 0 ? (
                    <ul>
                      {own.map((goal) => (
                        <li key={goal.id}>
                          <GoalSummary
                            goal={goal}
                            today={today}
                            snapshot={snapshot}
                            onOpen={() => openGoal(goal.id)}
                          />
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="flex items-center justify-between gap-3 pb-1 md:block">
                      <p className="text-sm text-neutral-400">{area.description}</p>
                      <button
                        type="button"
                        aria-label={`Add ${area.name.toLowerCase()} goal`}
                        onClick={() => startGoal({ area: area.id })}
                        className={`${CARD_BUTTON_CLASS} md:mt-3`}
                      >
                        Add goal
                      </button>
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </>
      )}

      <div
        className={clsx(
          "grid gap-3 empty:hidden",
          ahead.length > 0 && finished.length > 0 && "md:grid-cols-2",
        )}
      >
        {ahead.length > 0 ? (
          <Card id="milestones-ahead" title="Milestones ahead">
            <ul className="divide-y divide-white/10">
              {ahead.slice(0, MAX_AHEAD).map(({ goal, milestone }) => (
                <DetailRow
                  key={`${goal.id}-${milestone.id}`}
                  title={milestone.title}
                  detail={goal.data.title}
                  value={<MilestoneDate milestone={milestone} today={today} />}
                  onOpen={() => openGoal(goal.id)}
                />
              ))}
            </ul>
            {ahead.length > MAX_AHEAD ? (
              <p className="pt-2 text-sm text-neutral-400">and {ahead.length - MAX_AHEAD} more</p>
            ) : null}
          </Card>
        ) : null}
        {finished.length > 0 ? (
          <Card id="finished-goals" title="Finished goals">
            <ul className="divide-y divide-white/10">
              {finished.map((goal) => (
                <li key={goal.id}>
                  <button
                    type="button"
                    onClick={() => openGoal(goal.id)}
                    className={GOAL_BUTTON_CLASS}
                  >
                    <span className="block break-words text-neutral-100">{goal.data.title}</span>
                    <span className="block text-neutral-400">{areaName(goal.data.area)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </div>

      <NewGoalDialog
        open={createOpen}
        uid={uid}
        start={createStart}
        targets={targets}
        existingCount={goals.length}
        onClose={() => setCreateOpen(false)}
      />
      <GoalDialog
        goal={goals.find(({ id }) => id === shownId) ?? null}
        open={openId !== null}
        today={today}
        snapshot={snapshot}
        busy={shownId !== null && change.busy.has(shownId)}
        error={shownId ? changeError(shownId) : null}
        onChange={saveChange}
        onDelete={setDeleting}
        onClose={() => setOpenId(null)}
      />
      <ConfirmDialog
        open={deleting !== null}
        tone="danger"
        title={`Delete "${deleting?.data.title ?? ""}"?`}
        confirmLabel="Delete goal"
        busy={deleting !== null && removal.busy.has(deleting.id)}
        onConfirm={() => {
          if (!deleting) return;
          void removal
            .run(deleting.id, () => deleteDoc(goalPath(uid, deleting.id)))
            .then((isDeleted) => {
              if (!isDeleted) return;
              setDeleting(null);
              setOpenId(null);
            });
        }}
        onCancel={() => setDeleting(null)}
      >
        <p className="text-sm text-neutral-400">
          Its milestones go with it. This can&apos;t be undone.
        </p>
        <InlineError>{removal.error}</InlineError>
      </ConfirmDialog>
    </div>
  );
}

const GOAL_BUTTON_CLASS =
  "-mx-2 block min-h-11 w-[calc(100%+1rem)] rounded-lg px-2 py-2.5 text-left text-sm transition-colors hover:bg-[#242427] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent";

const STATUS_CLASSES: Partial<Record<GoalStatus, string>> = {
  on_track: "text-emerald-300",
  ahead: "text-emerald-300",
  done: "text-emerald-300",
  behind: "text-amber-200",
  blocked: "text-amber-200",
  off_track: "text-rose-300",
};

/** A goal's progress in a few lines. Opens everything about it. */
function GoalSummary({
  goal: { data },
  today,
  snapshot,
  onOpen,
}: {
  goal: GoalRow;
  today: string;
  snapshot: MetricSnapshot;
  onOpen: () => void;
}) {
  const progress = goalProgress(data, snapshot);
  const { deadlineLocalDate: deadline, status } = data;
  // "Needs data" is only worth saying when there is nothing else to show.
  const showsStatus = status !== "needs_data" || (!progress && data.state === "active");
  return (
    <button type="button" onClick={onOpen} className={GOAL_BUTTON_CLASS}>
      <span className="block break-words font-medium text-neutral-100">{data.title}</span>
      {progress && progress.share !== null ? (
        <span
          aria-hidden="true"
          className="mt-1.5 block h-2 overflow-hidden rounded-full bg-[#343438]"
        >
          <span
            className="block h-full rounded-full bg-accent"
            style={{ width: `${progress.share * 100}%` }}
          />
        </span>
      ) : null}
      {progress ? (
        <span className="mt-1.5 block tabular-nums text-neutral-400">
          {progress.value} {progress.rest}
        </span>
      ) : null}
      <span className="flex flex-wrap gap-x-3 text-neutral-400">
        {data.state === "later" ? <span>For later</span> : null}
        {showsStatus ? (
          <span className={STATUS_CLASSES[status]}>{STATUS_LABELS[status]}</span>
        ) : null}
        {deadline ? (
          <span className={deadline < today ? "text-rose-300" : undefined}>
            <span className="inline-block first-letter:uppercase">
              {timeLeftLabel(deadline, today)}
            </span>
          </span>
        ) : null}
      </span>
    </button>
  );
}

/** The most urgent goal, or the first active one. */
function MainGoalBlock({
  goal,
  today,
  snapshot,
  onNewGoal,
  todayAction,
}: {
  goal: GoalRow;
  today: string;
  snapshot: MetricSnapshot;
  onNewGoal: () => void;
  /** Adds the next step to Today. Null while no day is in progress. */
  todayAction: ReactNode;
}) {
  const { data } = goal;
  const progress = goalProgress(data, snapshot);
  const nextStep = goalNextStep(goal).title;
  const timeLeft = data.deadlineLocalDate ? timeLeftLabel(data.deadlineLocalDate, today) : null;
  const notes = [
    timeLeft ? `${timeLeft.charAt(0).toUpperCase()}${timeLeft.slice(1)}.` : null,
    nextStep !== data.title ? `Next step: ${nextStep}` : null,
  ].filter(Boolean);
  return (
    <Block labelledBy="main-goal-heading">
      <h2 id="main-goal-heading" className="break-words text-base font-semibold">
        {data.title}
      </h2>
      {progress ? (
        <p className="mt-1 text-lg font-medium leading-snug">
          <span className="mr-2 text-[56px] font-semibold leading-none tracking-tight tabular-nums">
            {progress.value}
          </span>
          {progress.rest}
        </p>
      ) : (
        <p className={`${BLOCK_STATEMENT_CLASS} mt-1`}>{STATUS_LABELS[data.status]}</p>
      )}
      {notes.length > 0 ? (
        <p className="mt-2 break-words text-sm text-[#c1d2da]">{notes.join(" ")}</p>
      ) : null}
      {progress && progress.share !== null ? (
        <div aria-hidden="true" className="mt-4 h-2 overflow-hidden rounded-full bg-white/20">
          <div
            className="h-full rounded-full bg-[#19c6ed] transition-[width] duration-300 motion-reduce:transition-none"
            style={{ width: `${progress.share * 100}%` }}
          />
        </div>
      ) : null}
      <div className="mt-5 flex flex-wrap gap-2">
        <button type="button" onClick={onNewGoal} className={BLUE_PRIMARY_BUTTON_CLASS}>
          <Plus aria-hidden="true" className="h-4 w-4" />
          New goal
        </button>
        {todayAction}
      </div>
    </Block>
  );
}

function FirstGoalBlock({ onStart }: { onStart: (title: string) => void }) {
  const [title, setTitle] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onStart(title.trim());
  };
  return (
    <Block labelledBy="first-goal-heading">
      <h2 id="first-goal-heading" className={BLOCK_STATEMENT_CLASS}>
        What do you want to be true in three months?
      </h2>
      <p className="mt-2 text-sm text-[#c1d2da]">
        Start with one. Its deadline, numbers and first milestone come next.
      </p>
      <form onSubmit={submit} className="mt-5 flex flex-col gap-3 sm:flex-row">
        <input
          aria-label="Your goal"
          placeholder="Type a goal"
          autoComplete="off"
          maxLength={GOAL_TITLE_MAX_LENGTH}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          className={`${BLOCK_FIELD_CLASS} h-11 min-w-0 sm:flex-1`}
        />
        <button type="submit" className={`${BLUE_PRIMARY_BUTTON_CLASS} shrink-0 self-start`}>
          New goal
        </button>
      </form>
    </Block>
  );
}

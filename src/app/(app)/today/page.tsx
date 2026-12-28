"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { waitForPendingWrites } from "firebase/firestore";
import { useRouter, useSearchParams } from "next/navigation";

import {
  backfillMinDate,
  isWithinBackfillWindow,
} from "@/components/checkin/DatePicker";
import AreaTiles from "@/components/today/AreaTiles";
import { ClosedDayBlock, PastDayBlock } from "@/components/today/DayRecordBlock";
import DayReviewDialog, { type DayReview } from "@/components/today/DayReviewDialog";
import DueTodayCard from "@/components/today/DueTodayCard";
import EditPrioritiesDialog from "@/components/today/EditPrioritiesDialog";
import GoalNudge from "@/components/today/GoalNudge";
import MorningStep, {
  EMPTY_MORNING_DRAFT,
  type MorningDraft,
} from "@/components/today/MorningStep";
import OfflinePlanNote from "@/components/today/OfflinePlanNote";
import PriorityBlock from "@/components/today/PriorityBlock";
import RoutinesCard, { ManageRoutinesDialog } from "@/components/today/RoutinesCard";
import ScheduleCard from "@/components/today/ScheduleCard";
import { CardSkeleton } from "@/components/today/SectionCard";
import TodayHeader from "@/components/today/TodayHeader";
import { useTodayActions } from "@/components/today/useTodayActions";
import { useTodayData } from "@/components/today/useTodayData";
import { useUserData } from "@/lib/data/UserDataProvider";
import { useActiveDay, type DayChangeResult } from "@/lib/day/ActiveDayProvider";
import type { DailyPriority } from "@/lib/db/types";
import { getFirebaseDb } from "@/lib/firebase";
import { addDaysIso, dowOfIso, resolveTimeBlocks } from "@/lib/routines/helpers";
import { dayName } from "@/lib/today/dates";
import {
  MAX_PRIORITIES,
  addPriority,
  buildSuggestions,
  dueTodos,
  goalNextStep,
  mergeEditedPriorities,
  unsupportedUrgentGoal,
} from "@/lib/today/priorities";
import { buildSchedule, nextEntry } from "@/lib/today/schedule";
import { getDayBlock, localTime, type DayBlock } from "@/lib/today/timeOfDay";
import {
  BLUE_HERO_BACKGROUND_STYLE,
  BLUE_HERO_CARD_CLASS,
} from "@/lib/ui/heroStyles";
import { useMediaQuery } from "@/lib/ui/useMediaQuery";
import { computeLocalDate } from "@/lib/workout/scheduling";

type CardName = "due" | "schedule" | "routines";

/** Phone order, below the block. Wide screens use two fixed columns instead. */
const CARD_ORDER: Record<DayBlock, CardName[]> = {
  morning: ["due", "schedule", "routines"],
  midday: ["schedule", "due", "routines"],
  evening: ["routines", "due", "schedule"],
  night: ["routines", "due", "schedule"],
};

/** On wide screens, a routine list longer than this spans the page in columns. */
const SIDE_ROUTINES = 5;

const NO_PRIORITIES: DailyPriority[] = [];

function useMinuteClock(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

export default function TodayPage() {
  const { uid, profile, program, programLoaded } = useUserData();
  const {
    activeDate: today,
    actualDate,
    timezone,
    hasActiveDay,
    isCarriedOver,
    startDay,
    closeDay,
    reopenDay,
    saving: daySaving,
    error: dayError,
  } = useActiveDay();
  const router = useRouter();
  const searchParams = useSearchParams();
  const now = useMinuteClock();
  const isWide = useMediaQuery("(min-width: 1024px)");

  const minDate = backfillMinDate(today);
  const dateParam = searchParams.get("date") ?? "";
  const date =
    /^\d{4}-\d{2}-\d{2}$/.test(dateParam) &&
    isWithinBackfillWindow(dateParam, today, minDate)
      ? dateParam
      : today;
  const isPastDay = date !== today;
  // Ending an earlier day leads to the actual date; ending today, to tomorrow.
  const nextDate = today < actualDate ? actualDate : addDaysIso(today, 1);

  /** For late and due todos, counted from the later of the open day and the actual date. */
  const tomorrow = addDaysIso(today > actualDate ? today : actualDate, 1);

  const data = useTodayData(uid, date, nextDate);
  const { day, nextDay, routines, calendarItems, earlierDays } = data;
  const daily = day.data;
  const todos = useMemo(() => data.todos ?? [], [data.todos]);
  const projects = useMemo(() => data.projects ?? [], [data.projects]);
  const goals = useMemo(() => data.goals ?? [], [data.goals]);
  const priorities = daily?.priorities ?? NO_PRIORITIES;
  const actions = useTodayActions({ uid: uid ?? "", date, priorities, todos, projects });
  const { stageClose } = actions;

  const mode = isPastDay
    ? "past"
    : hasActiveDay
      ? "active"
      : daily?.reviewedAt
        ? "closed"
        : "morning";

  // Each dialog belongs to the date it was opened for. If that day stops being
  // the one in progress, the dialog closes and its draft is dropped.
  const [editingDate, setEditingDate] = useState<string | null>(null);
  const [reviewingDate, setReviewingDate] = useState<string | null>(null);
  const [isManagingRoutines, setIsManagingRoutines] = useState(false);
  const [isEnding, setIsEnding] = useState(false);
  const isEditing = mode === "active" && editingDate === date;
  // Ending the day makes it inactive before the write is confirmed.
  const isReviewing = isEnding || (mode === "active" && reviewingDate === date);
  // Say so when unsaved changes go because the day was ended somewhere else.
  const dialogDirty = useRef(false);
  const setDialogDirty = useCallback((dirty: boolean) => {
    dialogDirty.current = dirty;
  }, []);
  const [lostChanges, setLostChanges] = useState(false);
  useEffect(() => {
    const openFor = editingDate ?? reviewingDate;
    if (openFor === null || isEnding || !dialogDirty.current) return;
    if (hasActiveDay && today === openFor) return;
    dialogDirty.current = false;
    setLostChanges(true);
  }, [editingDate, reviewingDate, isEnding, hasActiveDay, today]);
  const openDialog = (setDate: (value: string) => void) => {
    dialogDirty.current = false;
    setLostChanges(false);
    setDate(date);
  };

  const [morningDraft, setMorningDraft] = useState<MorningDraft>(EMPTY_MORNING_DRAFT);
  useEffect(() => setMorningDraft(EMPTY_MORNING_DRAFT), [date]);
  useEffect(() => {
    if (mode === "closed") setMorningDraft(EMPTY_MORNING_DRAFT);
  }, [mode]);

  useEffect(() => {
    if (!isEditing) setEditingDate(null);
  }, [isEditing]);
  useEffect(() => {
    if (!isReviewing) setReviewingDate(null);
  }, [isReviewing]);

  const [isSyncPending, setIsSyncPending] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const justEnded = useRef(false);

  const pickDate = useCallback(
    (next: string) => router.replace(next === today ? "/today" : `/today?date=${next}`),
    [router, today],
  );

  /** Say when a day change is only on this device, until it reaches the server. */
  const noteResult = useCallback((result: DayChangeResult) => {
    if (result === "pending") {
      setIsSyncPending(true);
      waitForPendingWrites(getFirebaseDb())
        .then(() => setIsSyncPending(false))
        .catch(() => setIsSyncPending(false));
    }
    return result === "saved" || result === "pending";
  }, []);

  const suggest = useCallback(
    (current: DailyPriority[]) =>
      buildSuggestions({
        current,
        earlierDays: (earlierDays ?? []).map((row) => row.data),
        todos,
        goals,
        today: date,
      }),
    [earlierDays, todos, goals, date],
  );

  const submitReview = useCallback(
    async (review: DayReview) => {
      setIsEnding(true);
      const result = await closeDay((batch) =>
        stageClose(batch, review, nextDate, nextDay.data?.priorities ?? []),
      );
      const ended = noteResult(result);
      if (ended) {
        justEnded.current = true;
        setReviewingDate(null);
      } else {
        // The rolled-back active day arrives just after the error. Wait for it,
        // so the dialog stays open with what was filled in.
        await new Promise((resolve) => window.setTimeout(resolve, 100));
      }
      setIsEnding(false);
      return ended;
    },
    [closeDay, stageClose, nextDate, nextDay, noteResult],
  );

  const due = useMemo(() => {
    const isChosen = (id: string) => priorities.some(({ todoId }) => todoId === id);
    const all = dueTodos(todos, today);
    return {
      all,
      open: all.filter(({ id }) => !isChosen(id)),
      done: todos.filter(({ id, data: todo }) => {
        if (!todo.done || !todo.completedAt || isChosen(id)) return false;
        const doneOn = computeLocalDate(todo.completedAt.toDate(), timezone);
        // Past midnight, work still belongs to the day that is open.
        return doneOn >= today && doneOn <= actualDate;
      }),
      undatedCount: todos.filter(
        ({ id, data: todo }) => !todo.done && !todo.dueDate && !isChosen(id),
      ).length,
    };
  }, [todos, priorities, today, actualDate, timezone]);

  const projectNames = useMemo(
    () => new Map(projects.map((project) => [project.id, project.data.name])),
    [projects],
  );
  const schedule = useMemo(
    () => (calendarItems && programLoaded ? buildSchedule(calendarItems, program, date) : null),
    [calendarItems, program, programLoaded, date],
  );
  const dayRoutines = useMemo(
    () =>
      routines?.filter(
        (row) => row.data.active && row.data.weekdays?.includes(dowOfIso(date)),
      ) ?? null,
    [routines, date],
  );

  if (!uid) return null;

  const isReady =
    profile !== null &&
    day.status !== "loading" &&
    earlierDays !== null &&
    data.todos !== null &&
    data.projects !== null &&
    data.goals !== null;
  const isActive = isReady && mode === "active";

  const block = getDayBlock(now, timezone, {
    wakeTime: profile?.wakeTime,
    bedTime: profile?.bedTime,
  });
  const isReviewTime = isCarriedOver || block === "evening" || block === "night";
  const time = date === actualDate ? localTime(now, timezone) : null;
  const nudgeGoal = isActive ? unsupportedUrgentGoal(goals, priorities, date) : null;

  /** `rest` is what follows on a phone, so the pinned start button can sit after it. */
  const renderBlock = (rest?: ReactNode) => {
    if (!isReady) return <BlockSkeleton />;
    if (mode === "past") {
      return (
        <PastDayBlock
          priorities={priorities}
          goals={goals}
          todos={todos}
          date={date}
          busyIds={actions.priorityAction.busy}
          error={actions.priorityAction.error}
          onOutcome={actions.setOutcome}
        />
      );
    }
    if (mode === "closed") {
      return (
        <ClosedDayBlock
          priorities={priorities}
          saving={daySaving}
          error={dayError}
          onReopen={() => void reopenDay(date).then(noteResult)}
        />
      );
    }
    if (mode === "morning") {
      return (
        <MorningStep
          key={date}
          stored={priorities}
          draft={morningDraft}
          onDraftChange={setMorningDraft}
          suggest={suggest}
          goals={goals}
          today={date}
          saving={daySaving}
          error={dayError}
          onStart={(chosen) => {
            setLostChanges(false);
            void startDay({ priorities: chosen }).then((result) => {
              // Kept after a failure, so it can be tried again.
              if (noteResult(result)) setMorningDraft(EMPTY_MORNING_DRAFT);
            });
          }}
          pinStart={!isWide}
        >
          {rest}
        </MorningStep>
      );
    }
    return (
      <PriorityBlock
        priorities={priorities}
        goals={goals}
        todos={todos}
        today={date}
        next={time && schedule ? nextEntry(schedule, time) : null}
        isReviewTime={isReviewTime}
        busyIds={actions.priorityAction.busy}
        error={isEditing ? null : actions.priorityAction.error}
        onToggle={actions.togglePriority}
        onEdit={() => openDialog(setEditingDate)}
        onReview={() => openDialog(setReviewingDate)}
      />
    );
  };

  const spansRoutines = isWide && (dayRoutines?.length ?? 0) > SIDE_ROUTINES;

  const cards: Record<CardName, () => JSX.Element> = {
    due: () =>
      isReady ? (
        <DueTodayCard
          key="due"
          open={due.open}
          done={due.done}
          undatedCount={due.undatedCount}
          projectNames={projectNames}
          today={today}
          moveTo={tomorrow}
          busyIds={actions.todoAction.busy}
          moving={actions.todoAction.busy.has("move")}
          error={actions.todoAction.error}
          onToggle={actions.toggleTodo}
          onMove={() => actions.moveTodos(due.open, tomorrow)}
        />
      ) : (
        <CardSkeleton key="due" />
      ),
    schedule: () =>
      schedule ? (
        <ScheduleCard
          key="schedule"
          entries={schedule}
          time={time}
          isPastDay={isPastDay}
          canStartWorkout={isActive}
        />
      ) : (
        <CardSkeleton key="schedule" />
      ),
    routines: () =>
      dayRoutines ? (
        <RoutinesCard
          key="routines"
          routines={dayRoutines}
          timeBlocks={resolveTimeBlocks(profile ?? undefined)}
          date={date}
          currentBlock={isPastDay ? null : block}
          isPastDay={isPastDay}
          busyIds={actions.routineAction.busy}
          error={actions.routineAction.error}
          onToggle={actions.toggleRoutine}
          onManage={() => setIsManagingRoutines(true)}
          inColumns={spansRoutines}
        />
      ) : (
        <CardSkeleton key="routines" />
      ),
  };

  const nudge = nudgeGoal ? (
    <GoalNudge
      key="nudge"
      goal={nudgeGoal}
      today={date}
      canAdd={priorities.length < MAX_PRIORITIES}
      busy={actions.priorityAction.busy.has("list")}
      onAdd={() =>
        void actions.savePriorities((current) =>
          addPriority(current, goalNextStep(nudgeGoal)),
        )
      }
    />
  ) : null;
  const tiles = profile ? (
    <AreaTiles
      key="tiles"
      daily={day.status === "loading" ? undefined : daily}
      expenses={data.expenses?.map((row) => row.data) ?? null}
      profile={profile}
      date={date}
      isPastDay={isPastDay}
    />
  ) : null;

  // Before the day starts and after it ends, there is nothing to check off.
  const shownCards: CardName[] =
    profile === null || mode === "active"
      ? CARD_ORDER[block]
      : mode === "past"
        ? ["routines", "schedule"]
        : ["schedule"];

  const renderPhone = () => {
    const rest = (
      <>
        {nudge}
        {shownCards.map((name) => cards[name]())}
        {tiles}
      </>
    );
    const holdsRest = isReady && mode === "morning";
    return (
      <div className="space-y-3">
        {renderBlock(rest)}
        {holdsRest ? null : rest}
      </div>
    );
  };

  /** Due today and Schedule grow, so both columns end at the same height. */
  const renderWide = () => {
    const routinesCard = shownCards.includes("routines") ? cards.routines() : null;
    return (
      <div className="space-y-3">
        <div className="grid grid-cols-[minmax(0,1.18fr)_minmax(0,1fr)] gap-3">
          <div className="flex min-w-0 flex-col gap-3">
            {renderBlock()}
            {nudge}
            {shownCards.includes("due") ? (
              <div className="grid flex-1">{cards.due()}</div>
            ) : null}
          </div>
          <div className="flex min-w-0 flex-col gap-3">
            <div className="grid flex-1">{cards.schedule()}</div>
            {spansRoutines ? null : routinesCard}
            {tiles}
          </div>
        </div>
        {spansRoutines ? routinesCard : null}
      </div>
    );
  };

  return (
    <section className="space-y-6 pb-12">
      <TodayHeader
        titleRef={titleRef}
        date={date}
        today={today}
        actualDate={actualDate}
        isCarriedOver={isCarriedOver}
        isLoading={profile === null}
        onPickDate={pickDate}
        onEndDay={
          isActive && !isReviewTime ? () => openDialog(setReviewingDate) : undefined
        }
      />

      {data.loadFailed ? (
        <p role="alert" className="text-sm text-rose-300">
          Some of today couldn&apos;t load. Check your connection and reload the page.
        </p>
      ) : null}
      {isActive && !isReviewing && dayError ? (
        <p role="alert" className="text-sm text-rose-300">
          {dayError}
        </p>
      ) : null}
      {isReady &&
      day.status === "unconfirmed" &&
      (mode === "morning" || mode === "active") ? (
        <OfflinePlanNote />
      ) : null}
      {lostChanges ? (
        <p role="status" className="text-sm text-amber-200">
          This day was ended on another device, so your changes here weren&apos;t saved.
        </p>
      ) : null}
      {isSyncPending ? (
        <p role="status" className="text-sm text-neutral-400">
          Saved on this device. It will sync when you&apos;re online.
        </p>
      ) : null}

      {isWide ? renderWide() : renderPhone()}

      <ManageRoutinesDialog
        open={isManagingRoutines}
        onOpenChange={setIsManagingRoutines}
      />
      <EditPrioritiesDialog
        open={isEditing}
        onOpenChange={(open) => setEditingDate(open ? date : null)}
        priorities={priorities}
        suggest={suggest}
        goals={goals}
        today={date}
        saving={actions.priorityAction.busy.has("list")}
        error={actions.priorityAction.error}
        onDirtyChange={setDialogDirty}
        onSave={(edited, opened) =>
          void actions
            .savePriorities((current) => mergeEditedPriorities(opened, edited, current))
            .then((saved) => {
              if (saved) setEditingDate(null);
            })
        }
      />
      <DayReviewDialog
        open={isReviewing}
        onOpenChange={(open) => setReviewingDate(open ? date : null)}
        onCloseAutoFocus={(event) => {
          if (!justEnded.current) return;
          justEnded.current = false;
          event.preventDefault();
          titleRef.current?.focus();
        }}
        date={date}
        nextDayLabel={isCarriedOver ? dayName(nextDate, date) : "tomorrow"}
        priorities={priorities}
        nextDay={nextDay}
        todos={todos}
        dueTodos={due.all}
        note={daily?.note ?? ""}
        error={dayError}
        onSubmit={submitReview}
        onDirtyChange={setDialogDirty}
      />
    </section>
  );
}

/** Same surface and rough height as the block it stands in for. */
function BlockSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading your day"
      style={BLUE_HERO_BACKGROUND_STYLE}
      className={`${BLUE_HERO_CARD_CLASS} min-h-[300px]`}
    >
      <div className="animate-pulse space-y-4 motion-reduce:animate-none">
        <div className="h-7 w-2/3 rounded-lg bg-white/10" />
        <div className="h-11 rounded-lg bg-white/10" />
        <div className="h-11 rounded-lg bg-white/10" />
      </div>
    </div>
  );
}

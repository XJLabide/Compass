"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { deleteDoc, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import clsx from "clsx";

import Agenda from "@/components/calendar/Agenda";
import CalendarItemDialog, { type NewItem } from "@/components/calendar/CalendarItemDialog";
import DayGrid from "@/components/calendar/DayGrid";
import DaySchedule from "@/components/calendar/DaySchedule";
import ItemRow, { type ItemActions } from "@/components/calendar/ItemRow";
import NextBlock from "@/components/calendar/NextBlock";
import QuickAddCard from "@/components/calendar/QuickAddCard";
import WeekGrid from "@/components/calendar/WeekGrid";
import Card, { CardSkeleton, InlineError } from "@/components/ui/Card";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import PageHeader from "@/components/ui/PageHeader";
import PageTabs from "@/components/ui/PageTabs";
import {
  addDaysIso,
  AGENDA_WINDOW_DAYS,
  buildDateRange,
  buildMonthCells,
  buildScheduleItems,
  localToday,
  monthAnchorFromIso,
  nextEventDate,
  shiftMonth,
  startOfWeekIso,
  viewTitle,
  type CalendarRow,
  type CalendarTarget,
  type CalendarView,
  type TodoRow,
} from "@/lib/calendar/items";
import { useUserData } from "@/lib/data/UserDataProvider";
import { useActiveDay } from "@/lib/day/ActiveDayProvider";
import {
  calendarItemPath,
  calendarItemsPath,
  projectsPath,
  sessionsPath,
  todoPath,
  todosPath,
} from "@/lib/db/paths";
import type { LocalDate, SessionDoc } from "@/lib/db/types";
import { waitForWriteAcknowledgement } from "@/lib/db/writeAck";
import { longDate } from "@/lib/today/dates";
import { buildSchedule } from "@/lib/today/schedule";
import { localTime } from "@/lib/today/timeOfDay";
import { setTodoDone, type ProjectRow } from "@/lib/todos/completion";
import { CARD_BUTTON_CLASS, SOLID_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import { useGuardedAction } from "@/lib/ui/useGuardedAction";
import { useMinuteClock } from "@/lib/ui/useMinuteClock";

const VIEWS: readonly { id: CalendarView; label: string }[] = [
  { id: "day", label: "Day" },
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
  { id: "agenda", label: "Agenda" },
];
/** What the arrows move by. */
const STEP_NAMES: Record<CalendarView, string> = {
  day: "day",
  week: "week",
  month: "month",
  agenda: "two weeks",
};
const LOAD_ERROR = "Couldn't load your calendar. Reload the page to try again.";

export default function CalendarPage() {
  const { uid, effectiveProfile, program } = useUserData();
  const now = useMinuteClock();
  const today = localToday(effectiveProfile?.timezone);
  const [view, setView] = useState<CalendarView>("month");
  // Until a date is picked, follow today, which can change once the profile's
  // timezone loads.
  const [pickedMonth, setMonthAnchor] = useState<Date | null>(null);
  const [pickedDate, setSelectedDate] = useState<LocalDate | null>(null);
  const monthAnchor = useMemo(
    () => pickedMonth ?? monthAnchorFromIso(today),
    [pickedMonth, today],
  );
  const selectedDate = pickedDate ?? today;
  const [items, setItems] = useState<CalendarRow[]>([]);
  const { activeDate } = useActiveDay();
  // Every todo, so completion can see done and undated ones; `todos` is shown.
  const [allTodos, setAllTodos] = useState<TodoRow[]>([]);
  const todos = useMemo(
    () => allTodos.filter((row) => Boolean(row.data.dueDate) && !row.data.done),
    [allTodos],
  );
  const [projects, setProjects] = useState<ProjectRow[] | null>(null);
  const [toggledId, setToggledId] = useState<string | null>(null);
  const {
    busy: togglingIds,
    error: toggleError,
    run: runToggle,
  } = useGuardedAction("Couldn't update that todo. Try again.");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  // Kept while the dialog closes, so its title does not change on the way out.
  const [editing, setEditing] = useState<CalendarTarget | null>(null);
  const [newItem, setNewItem] = useState<NewItem>();
  const [deleteTarget, setDeleteTarget] = useState<CalendarTarget | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    if (window.matchMedia("(max-width: 767px)").matches) {
      setView("agenda");
    }
  }, []);

  useEffect(() => {
    if (!uid) {
      setItems([]);
      setAllTodos([]);
      setProjects(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    const fail = (err: Error) => {
      console.error("Calendar failed to load", err);
      setError(LOAD_ERROR);
      setLoading(false);
    };
    const unsubItems = onSnapshot(
      query(calendarItemsPath(uid), orderBy("createdAt", "desc")),
      (snap) => {
        setItems(snap.docs.map((doc) => ({ id: doc.id, data: doc.data() })));
        setLoading(false);
      },
      fail,
    );

    const unsubTodos = onSnapshot(
      query(todosPath(uid), orderBy("createdAt", "desc")),
      (snap) => {
        setAllTodos(snap.docs.map((doc) => ({ id: doc.id, data: doc.data() })));
      },
      fail,
    );

    const unsubProjects = onSnapshot(
      query(projectsPath(uid)),
      (snap) => setProjects(snap.docs.map((doc) => ({ id: doc.id, data: doc.data() }))),
      fail,
    );

    return () => {
      unsubItems();
      unsubTodos();
      unsubProjects();
    };
  }, [uid]);

  // Today links here to add an event. The link is used once, so going back or
  // reloading does not open the form again.
  const router = useRouter();
  const isAdding = useSearchParams().get("add") === "event";
  useEffect(() => {
    if (!isAdding) return;
    setEditing(null);
    setNewItem({ kind: "event" });
    setDialogOpen(true);
    router.replace("/calendar");
  }, [isAdding, router]);

  // Only today's can change what is shown: no plan shows on earlier days.
  const [sessions, setSessions] = useState<{ id: string; data: SessionDoc }[]>([]);
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      query(sessionsPath(uid), where("localDate", "==", today)),
      (snap) => setSessions(snap.docs.map((doc) => ({ id: doc.id, data: doc.data() }))),
      // Without them the plan still shows, as not done yet.
      (err) => console.error("Today's workouts failed to load", err),
    );
  }, [uid, today]);

  const dayItems = (date: LocalDate) =>
    buildScheduleItems(date, items, todos, program, today, sessions);
  const withItems = (dates: LocalDate[]) =>
    dates.map((date) => ({ date, items: dayItems(date) }));

  async function toggleTodo(row: TodoRow) {
    if (!uid) return;
    setToggledId(row.id);
    await runToggle(row.id, () => {
      if (row.data.projectId && projects === null) {
        return Promise.reject(new Error("Projects are still loading."));
      }
      return setTodoDone(
        { uid, today: activeDate, todos: allTodos, projects: projects ?? [] },
        row,
        !row.data.done,
      );
    });
  }

  async function confirmDelete() {
    if (!uid || !deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const write =
        deleteTarget.kind === "todo"
          ? deleteDoc(todoPath(uid, deleteTarget.row.id))
          : deleteDoc(calendarItemPath(uid, deleteTarget.row.id));
      const result = await waitForWriteAcknowledgement(write);
      setDeleteTarget(null);
      if (result === "pending") {
        void write.catch((err) => {
          console.error("Calendar delete failed after dialog closed", err);
        });
      }
    } catch (err) {
      console.error("Calendar delete failed", err);
      setDeleteError("Couldn't delete that. Try again.");
    } finally {
      setDeleting(false);
    }
  }

  function goToToday() {
    setSelectedDate(null);
    setMonthAnchor(null);
  }

  function selectDate(iso: LocalDate) {
    setSelectedDate(iso);
    setMonthAnchor(monthAnchorFromIso(iso));
  }

  function moveCalendar(delta: -1 | 1) {
    if (view === "month") {
      setMonthAnchor(shiftMonth(monthAnchor, delta));
      return;
    }
    const days = view === "week" ? 7 : view === "agenda" ? AGENDA_WINDOW_DAYS : 1;
    selectDate(addDaysIso(selectedDate, delta * days));
  }

  function openAdd(item?: NewItem) {
    setEditing(null);
    setNewItem(item);
    setDialogOpen(true);
  }

  const actions: ItemActions = {
    onEdit: (target) => {
      setEditing(target);
      setDialogOpen(true);
    },
    onDelete: (target) => {
      setDeleteError(null);
      setDeleteTarget(target);
    },
    onToggleTodo: (row) => void toggleTodo(row),
    busyTodos: togglingIds,
    failedTodo: toggledId && toggleError ? { id: toggledId, message: toggleError } : null,
  };

  const title = viewTitle(view, selectedDate, monthAnchor);
  const arrowClass = clsx(SOLID_BUTTON_CLASS, "w-11 !px-0");
  const todayButton = (
    <button type="button" onClick={goToToday} className={`${CARD_BUTTON_CLASS} md:hidden`}>
      Today
    </button>
  );
  const dayGridProps = {
    today,
    selectedDate,
    itemsOn: dayItems,
    onSelect: selectDate,
  };
  const selectedItems = dayItems(selectedDate);
  const weekDays = buildDateRange(startOfWeekIso(selectedDate), 7);
  const addToDay = (
    <button
      type="button"
      onClick={() => openAdd()}
      aria-label={`Add to ${longDate(selectedDate)}`}
      className={CARD_BUTTON_CLASS}
    >
      <Plus aria-hidden="true" className="h-4 w-4" />
      Add
    </button>
  );

  const isEmpty = items.length === 0 && todos.length === 0 && !error;
  const laterDate = nextEventDate(items, today);
  const laterEntry = laterDate ? buildSchedule(items, null, laterDate)[0] : undefined;
  const quickAdd = isEmpty ? (
    <QuickAddCard date={selectedDate} isWide={view !== "month"} onAdd={openAdd} />
  ) : null;

  return (
    <div className="space-y-3">
      <PageHeader title="Calendar">
        <button
          type="button"
          onClick={() => moveCalendar(-1)}
          aria-label={`Previous ${STEP_NAMES[view]}`}
          className={arrowClass}
        >
          <ChevronLeft aria-hidden="true" className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={goToToday}
          className={clsx(SOLID_BUTTON_CLASS, "!hidden md:!inline-flex")}
        >
          Today
        </button>
        <button
          type="button"
          onClick={() => moveCalendar(1)}
          aria-label={`Next ${STEP_NAMES[view]}`}
          className={arrowClass}
        >
          <ChevronRight aria-hidden="true" className="h-4 w-4" />
        </button>
      </PageHeader>
      <div className="pb-2">
        <PageTabs label="Calendar views" tabs={VIEWS} active={view} onChange={setView} />
      </div>

      <InlineError>{error}</InlineError>
      {loading ? (
        <div role="status">
          <span className="sr-only">Loading calendar</span>
          <CardSkeleton />
        </div>
      ) : (
        <>
          <NextBlock
            entries={buildSchedule(items, null, today)}
            later={laterDate && laterEntry ? { date: laterDate, entry: laterEntry } : null}
            today={today}
            dueCount={todos.filter((row) => row.data.dueDate === today).length}
            time={localTime(now, effectiveProfile?.timezone ?? "")}
            isEmpty={isEmpty}
            hasWorkouts={buildDateRange(today, 7).some((date) => dayItems(date).length > 0)}
            onAdd={() => openAdd()}
          />

          {view === "month" ? (
            <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_20rem]">
              <Card id="month" title={title} action={todayButton}>
                <DayGrid
                  days={buildMonthCells(monthAnchor)}
                  month={monthAnchor}
                  showTitles
                  {...dayGridProps}
                />
              </Card>
              <div data-testid="selected-day-agenda" className="min-w-0 space-y-3">
                <Card id="selected-day" title={longDate(selectedDate)} action={addToDay}>
                  {selectedItems.length > 0 ? (
                    <ul className="divide-y divide-white/10">
                      {selectedItems.map((item) => (
                        <ItemRow key={`${item.kind}-${item.id}`} item={item} actions={actions} />
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-neutral-400">Nothing scheduled.</p>
                  )}
                </Card>
                {quickAdd}
              </div>
            </div>
          ) : null}

          {view === "day" ? (
            <Card id="day" title={title} action={todayButton}>
              <DaySchedule items={selectedItems} actions={actions} />
            </Card>
          ) : null}

          {view === "week" ? (
            <>
              <Card id="week" title={title} action={todayButton}>
                <div className="lg:hidden">
                  <DayGrid days={weekDays} {...dayGridProps} />
                </div>
                <div className="hidden lg:block">
                  <WeekGrid
                    days={withItems(weekDays)}
                    today={today}
                    selectedDate={selectedDate}
                    onSelect={selectDate}
                    onOpenDay={(iso) => {
                      selectDate(iso);
                      setView("day");
                    }}
                    actions={actions}
                  />
                </div>
              </Card>
              <div className="lg:hidden">
                <Card id="week-day" title={longDate(selectedDate)} action={addToDay}>
                  <DaySchedule items={selectedItems} actions={actions} />
                </Card>
              </div>
            </>
          ) : null}

          {view === "agenda" ? (
            <Card id="agenda" title={title} action={todayButton}>
              <Agenda
                days={withItems(buildDateRange(selectedDate, AGENDA_WINDOW_DAYS))}
                today={today}
                onSelect={selectDate}
                actions={actions}
              />
            </Card>
          ) : null}
          {view === "month" ? null : quickAdd}
        </>
      )}

      {uid ? (
        <CalendarItemDialog
          open={dialogOpen}
          uid={uid}
          selectedDate={selectedDate}
          editTarget={editing}
          newItem={newItem}
          onClose={() => setDialogOpen(false)}
        />
      ) : null}
      <ConfirmDialog
        open={deleteTarget !== null}
        title={deleteTarget ? `Delete ${deleteTarget.kind}?` : "Delete calendar item?"}
        confirmLabel="Delete"
        tone="danger"
        busy={deleting}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      >
        <p className="break-words text-sm text-neutral-400">
          This will remove &quot;{deleteTarget?.row.data.title}&quot; from your calendar
          {deleteTarget && isRepeating(deleteTarget) ? ", on every day it repeats" : ""}.
        </p>
        <InlineError>{deleteError}</InlineError>
      </ConfirmDialog>
    </div>
  );
}

function isRepeating(target: CalendarTarget): boolean {
  return (
    target.kind === "class" ||
    (target.kind === "event" && target.row.data.recurrence === "weekly")
  );
}

"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  addDoc,
  deleteDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { ArrowDown, ArrowUp, ChevronDown, Pause, Pencil, Play, Trash2 } from "lucide-react";
import clsx from "clsx";

import StartDayPrompt from "@/components/day/StartDayPrompt";
import TimeBlockManager from "@/components/todos/TimeBlockManager";
import Block from "@/components/ui/Block";
import Card, { CardSkeleton, InlineError } from "@/components/ui/Card";
import CheckRow from "@/components/ui/CheckRow";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import {
  BLOCK_FIELD_CLASS,
  FIELD_CLASS,
  FIELD_LABEL_CLASS,
  TextField,
} from "@/components/ui/Field";
import PageDialog, { PageDialogBody, PageDialogFooter } from "@/components/ui/PageDialog";
import RowMenu from "@/components/ui/RowMenu";
import { useUserData } from "@/lib/data/UserDataProvider";
import { useActiveDay } from "@/lib/day/ActiveDayProvider";
import { routinePath, routinesPath } from "@/lib/db/paths";
import type { RoutineDoc, RoutineTimeBlock } from "@/lib/db/types";
import { waitForWriteAcknowledgement } from "@/lib/db/writeAck";
import { getFirebaseDb } from "@/lib/firebase";
import {
  DOW_FULL,
  DOW_LABELS,
  DOW_PRESETS,
  FALLBACK_BLOCK_ID,
  addDaysIso,
  buildHeatmap,
  computeBestStreak,
  computeStreak,
  dowOfIso,
  formatSchedule,
  groupRoutinesByBlock,
  resolveTimeBlocks,
} from "@/lib/routines/helpers";
import { longDate } from "@/lib/today/dates";
import {
  BLUE_PRIMARY_BUTTON_CLASS,
  CARD_BUTTON_CLASS,
  SOLID_BUTTON_CLASS,
  SUBMIT_BUTTON_CLASS,
} from "@/lib/ui/heroStyles";
import { cn } from "@/lib/utils";

type Row = { id: string; data: RoutineDoc };

const BACKFILL_DAYS = 3;
const HISTORY_DAYS = 28;

/**
 * Every routine, by time of day. It is a tab on the Todos page, and the
 * content of "Manage routines" on Today, where the add form is a plain card.
 */
export default function RoutinesTab({ inDialog = false }: { inDialog?: boolean }) {
  const { uid, effectiveProfile } = useUserData();
  const { activeDate: today, hasActiveDay } = useActiveDay();

  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [managingBlocks, setManagingBlocks] = useState(false);

  // -- Time blocks from profile ------------------------------------------------
  const timeBlocks = useMemo(
    () => resolveTimeBlocks(effectiveProfile ?? undefined),
    [effectiveProfile],
  );

  // -- Add form state ----------------------------------------------------------
  const [name, setName] = useState("");
  const [weekdays, setWeekdays] = useState<number[]>(DOW_PRESETS.daily);
  const [selectedBlock, setSelectedBlock] = useState<string>(FALLBACK_BLOCK_ID);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    if (!uid) return;
    const q = query(routinesPath(uid), orderBy("createdAt", "desc"));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setRows(snap.docs.map((d) => ({ id: d.id, data: d.data() })));
        setError(null);
      },
      (err) => setError(err.message),
    );
    return () => unsub();
  }, [uid]);

  // -- Grouped routines --------------------------------------------------------
  const grouped = useMemo(() => {
    if (!rows) return null;
    return groupRoutinesByBlock(rows, timeBlocks);
  }, [rows, timeBlocks]);

  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const toggleCollapse = (blockId: string) => {
    const next = new Set(collapsed);
    if (!next.delete(blockId)) next.add(blockId);
    setCollapsed(next);
  };

  const handleAdd = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      const trimmed = name.trim();
      if (!trimmed || !uid || adding || weekdays.length === 0) return;
      setAdding(true);
      try {
        // Offline, the routine is on this device at once and syncs later.
        const write = addDoc(routinesPath(uid), {
          name: trimmed,
          weekdays: [...weekdays].sort(),
          active: true,
          done: {},
          timeBlock: selectedBlock,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        } as unknown as RoutineDoc);
        await waitForWriteAcknowledgement(write);
        setName("");
        setWeekdays(DOW_PRESETS.daily);
        setSelectedBlock(FALLBACK_BLOCK_ID);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to add routine");
      } finally {
        setAdding(false);
      }
    },
    [name, weekdays, uid, adding, selectedBlock],
  );

  const form = (
    <form onSubmit={handleAdd} className="mt-4 space-y-4">
      <div className="flex gap-2">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-label="New routine"
          placeholder="New routine"
          maxLength={200}
          autoComplete="off"
          enterKeyHint="done"
          className={cn(
            inDialog ? FIELD_CLASS : BLOCK_FIELD_CLASS,
            "h-11 min-w-0 flex-1",
          )}
        />
        <button
          type="submit"
          disabled={adding || !name.trim() || weekdays.length === 0}
          className={inDialog ? SUBMIT_BUTTON_CLASS : BLUE_PRIMARY_BUTTON_CLASS}
        >
          {adding ? "Adding..." : "Add"}
        </button>
      </div>
      {/* Asked once there is something to schedule. */}
      {name.trim() ? (
        <>
          <DayPicker value={weekdays} onChange={setWeekdays} />
          <TimeOfDayPicker
            blocks={timeBlocks}
            value={selectedBlock}
            onChange={setSelectedBlock}
          />
        </>
      ) : null}
    </form>
  );
  const isEmpty = rows?.length === 0;
  const hint = isEmpty ? "Small things you want to do most days." : null;

  return (
    <div className="space-y-3">
      {inDialog ? (
        <section aria-labelledby="add-routine-heading">
          <h2 id="add-routine-heading" className="text-base font-semibold text-white">
            Add a routine
          </h2>
          {hint ? <p className="mt-1 text-sm text-neutral-400">{hint}</p> : null}
          {form}
        </section>
      ) : (
        <Block labelledBy="add-routine-heading">
          <h2 id="add-routine-heading" className="text-xl font-semibold tracking-tight">
            What do you want to keep doing?
          </h2>
          {hint ? <p className="mt-1 text-sm text-[#c1d2da]">{hint}</p> : null}
          {form}
        </Block>
      )}

      {!hasActiveDay ? <StartDayPrompt action="check off routines" /> : null}
      <InlineError>{error}</InlineError>

      {grouped === null ? (
        <CardSkeleton />
      ) : (
        grouped.map(({ block, routines }) =>
          routines.length > 0 ? (
            <RoutineGroup
              key={block.id}
              uid={uid!}
              block={block}
              routines={routines}
              today={today}
              hasActiveDay={hasActiveDay}
              timeBlocks={timeBlocks}
              collapsed={collapsed.has(block.id)}
              onToggleCollapse={() => toggleCollapse(block.id)}
              onError={setError}
            />
          ) : null,
        )
      )}

      <button
        type="button"
        onClick={() => setManagingBlocks(true)}
        className={inDialog ? CARD_BUTTON_CLASS : SOLID_BUTTON_CLASS}
      >
        Edit times of day
      </button>
      {uid ? (
        <TimeBlockManager
          open={managingBlocks}
          uid={uid}
          blocks={timeBlocks}
          onDismiss={() => setManagingBlocks(false)}
        />
      ) : null}
    </div>
  );
}

function RoutineGroup({
  uid,
  block,
  routines,
  today,
  hasActiveDay,
  timeBlocks,
  collapsed,
  onToggleCollapse,
  onError,
}: {
  uid: string;
  block: RoutineTimeBlock;
  routines: Row[];
  today: string;
  hasActiveDay: boolean;
  timeBlocks: RoutineTimeBlock[];
  collapsed: boolean;
  onToggleCollapse: () => void;
  onError: (message: string) => void;
}) {
  const planned = routines.filter(
    ({ data }) => data.active && data.weekdays?.includes(dowOfIso(today)),
  );
  const doneCount = planned.filter(({ data }) => data.done?.[today]).length;

  const moveRoutine = useCallback(
    async (idx: number, dir: -1 | 1) => {
      const targetIdx = idx + dir;
      if (targetIdx < 0 || targetIdx >= routines.length) return;

      const batch = writeBatch(getFirebaseDb());

      routines.forEach((row, i) => {
        let nextOrder = i;
        if (i === idx) {
          nextOrder = targetIdx;
        } else if (i === targetIdx) {
          nextOrder = idx;
        }

        if (row.data.order !== nextOrder) {
          batch.update(routinePath(uid, row.id), {
            order: nextOrder,
            updatedAt: serverTimestamp(),
          });
        }
      });

      try {
        await batch.commit();
      } catch (err) {
        onError(err instanceof Error ? err.message : "Failed to reorder routines");
      }
    },
    [uid, routines, onError],
  );

  return (
    <Card
      id={`routines-${block.id}`}
      title={block.label}
      action={
        <button
          type="button"
          aria-expanded={!collapsed}
          aria-label={`${block.label}, ${doneCount} of ${planned.length} done today`}
          onClick={onToggleCollapse}
          className="-mr-2 flex min-h-11 items-center gap-2 rounded-full px-2 text-sm tabular-nums text-neutral-400 transition-colors hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
        >
          {planned.length > 0 ? `${doneCount} of ${planned.length} today` : "Not today"}
          <ChevronDown
            aria-hidden="true"
            className={clsx("h-5 w-5 transition-transform", !collapsed && "rotate-180")}
          />
        </button>
      }
    >
      {collapsed ? null : (
        <ul className="divide-y divide-white/10">
          {routines.map((row, index) => (
            <RoutineItem
              key={row.id}
              uid={uid}
              row={row}
              today={today}
              hasActiveDay={hasActiveDay}
              timeBlocks={timeBlocks}
              canMoveUp={index > 0}
              canMoveDown={index < routines.length - 1}
              onMove={(direction) => void moveRoutine(index, direction)}
              onError={onError}
            />
          ))}
        </ul>
      )}
    </Card>
  );
}

function RoutineItem({
  uid,
  row,
  today,
  hasActiveDay,
  timeBlocks,
  canMoveUp,
  canMoveDown,
  onMove,
  onError,
}: {
  uid: string;
  row: Row;
  today: string;
  hasActiveDay: boolean;
  timeBlocks: RoutineTimeBlock[];
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMove: (direction: -1 | 1) => void;
  onError: (message: string) => void;
}) {
  const { id, data } = row;
  const [editing, setEditing] = useState(false);
  const [fixingDays, setFixingDays] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [removing, setRemoving] = useState(false);

  const scheduledToday = data.weekdays.includes(dowOfIso(today));
  const doneToday = Boolean(data.done?.[today]);

  const streak = useMemo(
    () => computeStreak(data, today),
    [data, today],
  );
  const best = useMemo(() => computeBestStreak(data), [data]);
  const heatmap = useMemo(
    () => buildHeatmap(data, today, HISTORY_DAYS),
    [data, today],
  );

  const toggleDay = useCallback(
    async (date: string) => {
      // Backfill window: allow today and the prior BACKFILL_DAYS days only.
      if (!hasActiveDay) {
        onError("Start your day before marking routines done.");
        return;
      }
      const cutoff = addDaysIso(today, -BACKFILL_DAYS);
      if (date > today || date < cutoff) return;
      try {
        const next = { ...(data.done ?? {}) };
        if (next[date]) {
          delete next[date];
        } else {
          next[date] = true;
        }
        await waitForWriteAcknowledgement(
          updateDoc(routinePath(uid, id), {
            done: next,
            updatedAt: serverTimestamp(),
          }),
        );
      } catch (err) {
        onError(err instanceof Error ? err.message : "Failed to update");
      }
    },
    [uid, id, data.done, today, hasActiveDay, onError],
  );

  const setActive = useCallback(
    async (next: boolean) => {
      try {
        await updateDoc(routinePath(uid, id), {
          active: next,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        onError(err instanceof Error ? err.message : "Failed to update");
      }
    },
    [uid, id, onError],
  );

  const remove = useCallback(async () => {
    setRemoving(true);
    try {
      await waitForWriteAcknowledgement(deleteDoc(routinePath(uid, id)));
      setConfirmOpen(false);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to delete");
    } finally {
      setRemoving(false);
    }
  }, [uid, id, onError]);

  /** Days before today that can still be ticked or unticked, newest first. */
  const openDays = heatmap
    .filter(
      ({ date, scheduled }) =>
        scheduled && date < today && date >= addDaysIso(today, -BACKFILL_DAYS),
    )
    .reverse();
  const canFix = hasActiveDay && data.active && openDays.length > 0;
  const plannedDays = heatmap.filter(({ scheduled }) => scheduled);
  const historyLabel = `Last ${HISTORY_DAYS} days: ${
    plannedDays.filter(({ done }) => done).length
  } of ${plannedDays.length} done`;

  return (
    <li className="py-1">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <CheckRow
            label={data.name}
            checked={doneToday}
            disabled={!hasActiveDay || !scheduledToday || !data.active}
            onToggle={() => void toggleDay(today)}
            detail={
              <span className="flex flex-wrap gap-x-3">
                {data.active ? null : <span className="text-amber-300">Paused</span>}
                <span>{formatSchedule(data.weekdays)}</span>
                <span className="tabular-nums">
                  Streak {streak}, best {best}
                </span>
              </span>
            }
          />
        </div>
        <RowMenu
          name={data.name}
          actions={[
            { label: "Edit", Icon: Pencil, onSelect: () => setEditing(true), opensDialog: true },
            { label: "Move up", Icon: ArrowUp, onSelect: () => onMove(-1), disabled: !canMoveUp },
            {
              label: "Move down",
              Icon: ArrowDown,
              onSelect: () => onMove(1),
              disabled: !canMoveDown,
            },
            data.active
              ? { label: "Pause", Icon: Pause, onSelect: () => void setActive(false) }
              : { label: "Resume", Icon: Play, onSelect: () => void setActive(true) },
            {
              label: "Delete",
              Icon: Trash2,
              onSelect: () => setConfirmOpen(true),
              opensDialog: true,
              danger: true,
            },
          ]}
        />
      </div>

      {canFix ? (
        <button
          type="button"
          onClick={() => setFixingDays(true)}
          aria-label={`${data.name}. ${historyLabel}. Change an earlier day`}
          className="flex h-11 w-full items-center rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
        >
          <HistoryStrip days={heatmap} />
        </button>
      ) : (
        <div role="img" aria-label={historyLabel} className="flex h-8 items-center">
          <HistoryStrip days={heatmap} />
        </div>
      )}

      <PageDialog
        open={fixingDays}
        onOpenChange={setFixingDays}
        title={data.name}
        description={`Tick a day you forgot. You can change the last ${BACKFILL_DAYS} days.`}
      >
        <PageDialogBody>
          <ul className="divide-y divide-white/10">
            {openDays.map(({ date, done }) => (
              <li key={date} className="py-1">
                <CheckRow
                  label={longDate(date)}
                  checked={done}
                  onToggle={() => void toggleDay(date)}
                />
              </li>
            ))}
          </ul>
        </PageDialogBody>
      </PageDialog>
      <PageDialog
        open={editing}
        onOpenChange={setEditing}
        title="Edit routine"
        description="Change its name, its days, or when in the day it belongs."
      >
        <EditRoutineForm
          uid={uid}
          row={row}
          timeBlocks={timeBlocks}
          onClose={() => setEditing(false)}
        />
      </PageDialog>
      <ConfirmDialog
        open={confirmOpen}
        tone="danger"
        title={`Delete "${data.name}"?`}
        description="This routine and its entire streak history will be removed. This can't be undone."
        confirmLabel="Delete"
        busy={removing}
        onConfirm={remove}
        onCancel={() => setConfirmOpen(false)}
      />
    </li>
  );
}

function HistoryStrip({ days }: { days: ReturnType<typeof buildHeatmap> }) {
  return (
    <span aria-hidden="true" className="flex w-full gap-[3px] sm:max-w-md">
      {days.map(({ date, scheduled, done, isToday }) => (
        <span
          key={date}
          className={clsx(
            "h-3 flex-1 rounded-[3px]",
            done ? "bg-emerald-400" : scheduled ? "bg-[#55555d]" : "bg-[#242427]",
            isToday && "ring-1 ring-white/50",
          )}
        />
      ))}
    </span>
  );
}

function EditRoutineForm({
  uid,
  row,
  timeBlocks,
  onClose,
}: {
  uid: string;
  row: Row;
  timeBlocks: RoutineTimeBlock[];
  onClose: () => void;
}) {
  const fieldId = `routine-name-${row.id}`;
  const [name, setName] = useState(row.data.name);
  const [weekdays, setWeekdays] = useState<number[]>(row.data.weekdays);
  const [block, setBlock] = useState(row.data.timeBlock ?? FALLBACK_BLOCK_ID);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canSave = !saving && name.trim() !== "" && weekdays.length > 0;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSave) return;
    setSaving(true);
    setError(null);
    try {
      await waitForWriteAcknowledgement(
        updateDoc(routinePath(uid, row.id), {
          name: name.trim(),
          weekdays: [...weekdays].sort(),
          timeBlock: block,
          updatedAt: serverTimestamp(),
        }),
      );
      onClose();
    } catch {
      setError("Couldn't save that routine. Try again.");
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
      <PageDialogBody>
        <div className="space-y-5 pt-1">
          <TextField
            id={fieldId}
            label="Routine"
            maxLength={200}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <DayPicker value={weekdays} onChange={setWeekdays} />
          <TimeOfDayPicker blocks={timeBlocks} value={block} onChange={setBlock} />
        </div>
      </PageDialogBody>
      <PageDialogFooter>
        <button type="submit" disabled={!canSave} className={`${SUBMIT_BUTTON_CLASS} w-full`}>
          {saving ? "Saving..." : "Save routine"}
        </button>
        <InlineError>{error}</InlineError>
      </PageDialogFooter>
    </form>
  );
}

const PRESETS = [
  { label: "Every day", days: DOW_PRESETS.daily },
  { label: "Weekdays", days: DOW_PRESETS.weekdays },
  { label: "Weekends", days: DOW_PRESETS.weekends },
];

function DayPicker({
  value,
  onChange,
}: {
  value: number[];
  onChange: (next: number[]) => void;
}) {
  return (
    <div role="group" aria-label="Days" className="space-y-2">
      <p aria-hidden="true" className={FIELD_LABEL_CLASS}>
        Days
      </p>
      <div className="grid grid-cols-7 gap-1 sm:max-w-md">
        {DOW_LABELS.map((label, day) => (
          <Choice
            key={DOW_FULL[day]}
            label={DOW_FULL[day]}
            selected={value.includes(day)}
            onClick={() =>
              onChange(
                value.includes(day)
                  ? value.filter((other) => other !== day)
                  : [...value, day].sort(),
              )
            }
            className="px-0"
          >
            {label}
          </Choice>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {PRESETS.map(({ label, days }) => (
          <Choice
            key={label}
            selected={value.length === days.length && days.every((day) => value.includes(day))}
            onClick={() => onChange([...days])}
          >
            {label}
          </Choice>
        ))}
      </div>
    </div>
  );
}

function TimeOfDayPicker({
  blocks,
  value,
  onChange,
}: {
  blocks: RoutineTimeBlock[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <div role="group" aria-label="Time of day" className="space-y-2">
      <p aria-hidden="true" className={FIELD_LABEL_CLASS}>
        Time of day
      </p>
      <div className="flex flex-wrap gap-2">
        {blocks.map((block) => (
          <Choice
            key={block.id}
            selected={block.id === value}
            onClick={() => onChange(block.id)}
          >
            {block.label}
          </Choice>
        ))}
      </div>
    </div>
  );
}

function Choice({
  label,
  selected,
  onClick,
  className,
  children,
}: {
  /** Accessible name, when the text shown is too short to be one. */
  label?: string;
  selected: boolean;
  onClick: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "min-h-11 rounded-full px-4 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
        selected
          ? "bg-accent text-neutral-950"
          : "bg-[#303034] text-neutral-200 hover:bg-[#3a3a3f]",
        className,
      )}
    >
      {children}
    </button>
  );
}

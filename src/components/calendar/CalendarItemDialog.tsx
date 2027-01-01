"use client";

import { useState, type FormEvent } from "react";
import {
  addDoc,
  deleteField,
  serverTimestamp,
  updateDoc,
  type UpdateData,
} from "firebase/firestore";

import { InlineError } from "@/components/ui/Card";
import Choice from "@/components/ui/Choice";
import ChoiceGroup from "@/components/ui/ChoiceGroup";
import { FIELD_LABEL_CLASS, SelectField, TextField } from "@/components/ui/Field";
import PageDialog, { PageDialogBody, PageDialogFooter } from "@/components/ui/PageDialog";
import { weekdayOf, type CalendarTarget, type ItemKind } from "@/lib/calendar/items";
import { calendarItemPath, calendarItemsPath, todoPath, todosPath } from "@/lib/db/paths";
import type {
  CalendarItemDoc,
  CalendarItemRecurrence,
  LocalDate,
  TodoDoc,
  TodoPriority,
} from "@/lib/db/types";
import { waitForWriteAcknowledgement } from "@/lib/db/writeAck";
import { DOW_FULL, DOW_LABELS } from "@/lib/routines/helpers";
import { longDate } from "@/lib/today/dates";
import { SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";

const KINDS: readonly { id: ItemKind; label: string }[] = [
  { id: "event", label: "Event" },
  { id: "class", label: "Class" },
  { id: "todo", label: "Todo" },
];
const REPEATS: readonly { id: CalendarItemRecurrence; label: string }[] = [
  { id: "none", label: "One time" },
  { id: "weekly", label: "Every week" },
];
const TITLE_EXAMPLES: Record<ItemKind, string> = {
  class: "e.g. Biology lecture",
  event: "e.g. Study group",
  todo: "e.g. Submit assignment",
};
/** What a new item starts as. */
export interface NewItem {
  kind: ItemKind;
  recurrence?: CalendarItemRecurrence;
  title?: string;
  startTime?: string;
  endTime?: string;
}

const DATE_FIELD_CLASS = "cashflow-date-input [color-scheme:dark]";

function optionalStringField(value: string) {
  const trimmed = value.trim();
  return trimmed ? trimmed : deleteField();
}

function editNote({ kind, row }: CalendarTarget): string {
  if (kind === "todo") return "Change its title, due date or priority.";
  return kind === "class" || row.data.recurrence === "weekly"
    ? "Changes apply to every day it repeats."
    : "Change its title, date, time or location.";
}

/** Adds an event, class or todo, or edits the one in `editTarget`. */
export default function CalendarItemDialog({
  open,
  uid,
  selectedDate,
  editTarget,
  newItem,
  onClose,
}: {
  open: boolean;
  uid: string;
  selectedDate: LocalDate;
  editTarget: CalendarTarget | null;
  newItem?: NewItem;
  onClose: () => void;
}) {
  return (
    <PageDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={editTarget ? `Edit ${editTarget.kind}` : "Add to calendar"}
      description={editTarget ? editNote(editTarget) : longDate(selectedDate)}
    >
      <ItemForm
        uid={uid}
        selectedDate={selectedDate}
        editTarget={editTarget}
        newItem={newItem}
        onClose={onClose}
      />
    </PageDialog>
  );
}

function ItemForm({
  uid,
  selectedDate,
  editTarget,
  newItem,
  onClose,
}: {
  uid: string;
  selectedDate: LocalDate;
  editTarget: CalendarTarget | null;
  newItem?: NewItem;
  onClose: () => void;
}) {
  const isEditing = Boolean(editTarget);
  const selectedDow = weekdayOf(selectedDate);
  const initialKind = editTarget?.kind ?? newItem?.kind ?? "event";
  const initialItem =
    editTarget?.kind === "class" || editTarget?.kind === "event"
      ? editTarget.row.data
      : null;
  const initialTodo = editTarget?.kind === "todo" ? editTarget.row.data : null;
  const [kind, setKind] = useState<ItemKind>(initialKind);
  const [title, setTitle] = useState(
    initialItem?.title ?? initialTodo?.title ?? newItem?.title ?? "",
  );
  const [classWeekdays, setClassWeekdays] = useState<number[]>(
    editTarget?.kind === "class" ? editTarget.row.data.weekdays : [selectedDow],
  );
  const [eventWeekdays, setEventWeekdays] = useState<number[]>(
    editTarget?.kind === "event" && editTarget.row.data.weekdays
      ? editTarget.row.data.weekdays
      : [selectedDow],
  );
  const [startTime, setStartTime] = useState(
    initialItem?.startTime ?? newItem?.startTime ?? "09:00",
  );
  const [endTime, setEndTime] = useState(
    initialItem?.endTime ?? newItem?.endTime ?? "10:15",
  );
  const [location, setLocation] = useState(initialItem?.location ?? "");
  const [termStart, setTermStart] = useState(
    editTarget?.kind === "class" ? editTarget.row.data.startDate ?? "" : "",
  );
  const [termEnd, setTermEnd] = useState(
    editTarget?.kind === "class" ? editTarget.row.data.endDate ?? "" : "",
  );
  const [eventDate, setEventDate] = useState(
    editTarget?.kind === "event"
      ? editTarget.row.data.date ?? selectedDate
      : selectedDate,
  );
  const [eventRecurrence, setEventRecurrence] =
    useState<CalendarItemRecurrence>(
      editTarget?.kind === "event" ? editTarget.row.data.recurrence : newItem?.recurrence ?? "none",
    );
  const [todoDueDate, setTodoDueDate] = useState(
    initialTodo?.dueDate ?? selectedDate,
  );
  const [priority, setPriority] = useState<TodoPriority | "none">(
    initialTodo?.priority ?? "none",
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle || saving) return;

    setSaving(true);
    setError(null);
    try {
      let write: Promise<unknown>;
      if (kind === "class") {
        const editPayload = {
          type: "class",
          title: trimmedTitle,
          weekdays: classWeekdays.length > 0 ? classWeekdays : [selectedDow],
          startTime,
          endTime,
          location: optionalStringField(location),
          startDate: termStart || deleteField(),
          endDate: termEnd || deleteField(),
          active: true,
          updatedAt: serverTimestamp(),
        };
        if (editTarget?.kind === "class") {
          write = updateDoc(calendarItemPath(uid, editTarget.row.id), editPayload);
        } else {
          write = addDoc(calendarItemsPath(uid), {
            type: "class",
            title: trimmedTitle,
            weekdays: classWeekdays.length > 0 ? classWeekdays : [selectedDow],
            startTime,
            endTime,
            ...(location.trim() ? { location: location.trim() } : {}),
            ...(termStart ? { startDate: termStart } : {}),
            ...(termEnd ? { endDate: termEnd } : {}),
            active: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          } as unknown as CalendarItemDoc);
        }
      } else if (kind === "event") {
        const editPayload = {
          type: "event",
          title: trimmedTitle,
          recurrence: eventRecurrence,
          date: eventRecurrence === "none" ? eventDate : deleteField(),
          weekdays:
            eventRecurrence === "weekly"
              ? eventWeekdays.length > 0
                ? eventWeekdays
                : [selectedDow]
              : deleteField(),
          startTime: startTime || deleteField(),
          endTime: endTime || deleteField(),
          location: optionalStringField(location),
          active: true,
          updatedAt: serverTimestamp(),
        };
        if (editTarget?.kind === "event") {
          write = updateDoc(calendarItemPath(uid, editTarget.row.id), editPayload);
        } else {
          write = addDoc(calendarItemsPath(uid), {
            type: "event",
            title: trimmedTitle,
            recurrence: eventRecurrence,
            ...(eventRecurrence === "none"
              ? { date: eventDate }
              : {
                  weekdays:
                    eventWeekdays.length > 0 ? eventWeekdays : [selectedDow],
                }),
            ...(startTime ? { startTime } : {}),
            ...(endTime ? { endTime } : {}),
            ...(location.trim() ? { location: location.trim() } : {}),
            active: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          } as unknown as CalendarItemDoc);
        }
      } else {
        if (editTarget?.kind === "todo") {
          const payload: UpdateData<TodoDoc> = {
            title: trimmedTitle,
            dueDate: todoDueDate,
            priority: priority !== "none" ? priority : deleteField(),
            updatedAt: serverTimestamp(),
          };
          write = updateDoc(todoPath(uid, editTarget.row.id), payload);
        } else {
          write = addDoc(todosPath(uid), {
            title: trimmedTitle,
            dueDate: todoDueDate,
            ...(priority !== "none" ? { priority } : {}),
            done: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          } as unknown as TodoDoc);
        }
      }
      const result = await waitForWriteAcknowledgement(write);
      onClose();
      if (result === "pending") {
        void write.catch((err) => {
          console.error("Calendar save failed after modal closed", err);
        });
      }
    } catch (err) {
      console.error("Calendar save failed", err);
      setError("Couldn't save that. Try again.");
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      data-testid="calendar-add-modal"
      className="flex min-h-0 flex-1 flex-col"
    >
      <PageDialogBody>
        <div className="space-y-4 pt-1">
          {isEditing ? null : (
            <ChoiceGroup label="Type" options={KINDS} value={kind} onChange={setKind} />
          )}
          <TextField
            id="calendar-title"
            label="Title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            required
            autoFocus
            placeholder={TITLE_EXAMPLES[kind]}
          />

          {kind === "event" ? (
            <ChoiceGroup
              label="Repeats"
              options={REPEATS}
              value={eventRecurrence}
              onChange={setEventRecurrence}
            />
          ) : null}
          {kind === "event" && eventRecurrence === "none" ? (
            <TextField
              id="calendar-date"
              label="Date"
              type="date"
              required
              value={eventDate}
              onChange={(event) => setEventDate(event.target.value)}
              className={DATE_FIELD_CLASS}
            />
          ) : null}
          {kind === "class" ? (
            <WeekdayPicker days={classWeekdays} onChange={setClassWeekdays} />
          ) : null}
          {kind === "event" && eventRecurrence === "weekly" ? (
            <WeekdayPicker days={eventWeekdays} onChange={setEventWeekdays} />
          ) : null}

          {kind === "todo" ? (
            <>
              <TextField
                id="calendar-due-date"
                label="Due date"
                type="date"
                required
                value={todoDueDate}
                onChange={(event) => setTodoDueDate(event.target.value)}
                className={DATE_FIELD_CLASS}
              />
              <SelectField
                id="calendar-priority"
                label="Priority"
                value={priority}
                onChange={(event) => setPriority(event.target.value as TodoPriority | "none")}
              >
                <option value="none">No priority</option>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </SelectField>
            </>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <TextField
                  id="calendar-start"
                  label={kind === "event" ? "Starts, optional" : "Starts"}
                  type="time"
                  required={kind === "class"}
                  value={startTime}
                  onChange={(event) => setStartTime(event.target.value)}
                  className={DATE_FIELD_CLASS}
                />
                <TextField
                  id="calendar-end"
                  label={kind === "event" ? "Ends, optional" : "Ends"}
                  type="time"
                  required={kind === "class"}
                  value={endTime}
                  onChange={(event) => setEndTime(event.target.value)}
                  className={DATE_FIELD_CLASS}
                />
              </div>
              <TextField
                id="calendar-location"
                label="Location, optional"
                placeholder="Room, building or link"
                value={location}
                onChange={(event) => setLocation(event.target.value)}
              />
            </>
          )}
          {kind === "class" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField
                id="calendar-term-start"
                label="Term starts, optional"
                type="date"
                value={termStart}
                onChange={(event) => setTermStart(event.target.value)}
                className={DATE_FIELD_CLASS}
              />
              <TextField
                id="calendar-term-end"
                label="Term ends, optional"
                type="date"
                value={termEnd}
                onChange={(event) => setTermEnd(event.target.value)}
                className={DATE_FIELD_CLASS}
              />
            </div>
          ) : null}
        </div>
      </PageDialogBody>
      <PageDialogFooter>
        <button
          type="submit"
          data-testid="calendar-create-submit"
          disabled={saving || !title.trim()}
          className={`${SUBMIT_BUTTON_CLASS} w-full`}
        >
          {saving ? "Saving..." : isEditing ? "Save changes" : `Add ${kind}`}
        </button>
        <InlineError>{error}</InlineError>
      </PageDialogFooter>
    </form>
  );
}

function WeekdayPicker({
  days,
  onChange,
}: {
  days: number[];
  onChange: (days: number[]) => void;
}) {
  return (
    <div role="group" aria-label="Repeats on" className="space-y-2">
      <p aria-hidden="true" className={FIELD_LABEL_CLASS}>
        Repeats on
      </p>
      <div className="grid grid-cols-7 gap-1 sm:max-w-md">
        {DOW_LABELS.map((label, day) => (
          <Choice
            key={DOW_FULL[day]}
            label={DOW_FULL[day]}
            selected={days.includes(day)}
            onClick={() =>
              onChange(
                days.includes(day)
                  ? days.filter((other) => other !== day)
                  : [...days, day].sort((a, b) => a - b),
              )
            }
            className="px-0"
          >
            {label}
          </Choice>
        ))}
      </div>
    </div>
  );
}

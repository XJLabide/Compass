"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  addDoc,
  deleteDoc,
  deleteField,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  type FieldValue,
} from "firebase/firestore";
import clsx from "clsx";
import {
  CalendarDays,
  CheckCircle2,
  Circle,
  KanbanSquare,
  Pencil,
  Plus,
  Repeat,
  Save,
  Trash2,
  X,
} from "lucide-react";

import { useUserData } from "@/lib/data/UserDataProvider";
import { useActiveDay } from "@/lib/day/ActiveDayProvider";
import { projectsPath, todoPath, todosPath } from "@/lib/db/paths";
import type { TodoDoc, TodoRecurrence } from "@/lib/db/types";
import { setTodoDone, type ProjectRow } from "@/lib/todos/completion";
import { useGuardedAction } from "@/lib/ui/useGuardedAction";
import Skeleton from "@/components/ui/Skeleton";
import StartDayPrompt from "@/components/day/StartDayPrompt";

type Row = { id: string; data: TodoDoc };

export default function TodosTab() {
  const { uid } = useUserData();
  const { activeDate: today, hasActiveDay } = useActiveDay();

  const [rows, setRows] = useState<Row[] | null>(null);
  /** Null until loaded, so a project todo is never completed without its board. */
  const [projects, setProjects] = useState<ProjectRow[] | null>(null);
  const [projectsFailed, setProjectsFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const {
    busy: togglingIds,
    error: toggleError,
    run: runToggle,
  } = useGuardedAction("Couldn't update that todo. Try again.");

  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState<string>("");
  const [recurrence, setRecurrence] = useState<TodoRecurrence>("none");
  const [adding, setAdding] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!uid) return;
    const q = query(todosPath(uid), orderBy("createdAt", "desc"));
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

  useEffect(() => {
    if (!uid) return;
    const unsub = onSnapshot(
      query(projectsPath(uid), orderBy("createdAt", "desc")),
      (snap) => {
        setProjects(snap.docs.map((d) => ({ id: d.id, data: d.data() })));
        setProjectsFailed(false);
      },
      () => setProjectsFailed(true),
    );
    return () => unsub();
  }, [uid]);

  const projectNames = useMemo(() => {
    const names = new Map<string, string>();
    for (const project of projects ?? []) names.set(project.id, project.data.name);
    return names;
  }, [projects]);

  const grouped = useMemo(() => {
    const open: Row[] = [];
    const done: Row[] = [];
    for (const r of rows ?? []) (r.data.done ? done : open).push(r);
    const overdue: Row[] = [];
    const todayItems: Row[] = [];
    const upcoming: Row[] = [];
    const noDate: Row[] = [];
    for (const r of open) {
      const due = r.data.dueDate;
      if (!due) {
        noDate.push(r);
      } else if (due < today) {
        overdue.push(r);
      } else if (due === today) {
        todayItems.push(r);
      } else {
        upcoming.push(r);
      }
    }
    return { overdue, todayItems, upcoming, noDate, done };
  }, [rows, today]);

  const handleAdd = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      const t = title.trim();
      if (!t || !uid || adding) return;
      setAdding(true);
      try {
        const payload: Record<string, unknown> = {
          title: t,
          done: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (dueDate) payload.dueDate = dueDate;
        if (recurrence !== "none") payload.recurrence = recurrence;
        await addDoc(todosPath(uid), payload as unknown as TodoDoc);
        setTitle("");
        setDueDate("");
        setRecurrence("none");
        inputRef.current?.focus();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to add todo");
      } finally {
        setAdding(false);
      }
    },
    [title, uid, adding, dueDate, recurrence],
  );

  const toggle = useCallback(
    (row: Row) => {
      if (!uid || rows === null) return;
      if (!hasActiveDay) {
        setError("Start your day before completing todos.");
        return;
      }
      if (row.data.projectId && projects === null) {
        if (!projectsFailed) {
          setError("Projects are still loading. Try again in a moment.");
        }
        return;
      }
      setError(null);
      void runToggle(row.id, () =>
        setTodoDone(
          { uid, today, todos: rows, projects: projects ?? [] },
          row,
          !row.data.done,
        ),
      );
    },
    [uid, today, hasActiveDay, rows, projects, projectsFailed, runToggle],
  );

  const remove = useCallback(
    async (row: Row) => {
      if (!uid) return;
      try {
        await deleteDoc(todoPath(uid, row.id));
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to delete");
      }
    },
    [uid],
  );

  const saveEdit = useCallback(
    async (
      row: Row,
      patch: { title: string; dueDate: string; recurrence: TodoRecurrence },
    ) => {
      if (!uid) return;
      const update: Record<string, string | FieldValue> = {
        title: patch.title.trim(),
        updatedAt: serverTimestamp(),
        dueDate: patch.dueDate || deleteField(),
        recurrence:
          patch.recurrence && patch.recurrence !== "none"
            ? patch.recurrence
            : deleteField(),
      };
      try {
        await updateDoc(todoPath(uid, row.id), update);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to save");
      }
    },
    [uid],
  );

  return (
    <section className="space-y-4">
      <form
        onSubmit={handleAdd}
        className="space-y-2 rounded-xl border border-border bg-neutral-900/40 p-3"
      >
        <div className="flex items-center gap-2">
          <Plus aria-hidden className="h-5 w-5 shrink-0 text-accent" />
          <input
            ref={inputRef}
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Add a task and press Enter"
            className="h-10 flex-1 bg-transparent text-sm text-neutral-100 placeholder:text-muted focus:outline-none"
          />
          <button
            type="submit"
            disabled={adding || title.trim().length === 0}
            className="rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-neutral-900 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {adding ? "Adding…" : "Add"}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 rounded-md border border-border bg-neutral-900 px-2 py-1.5">
            <CalendarDays className="h-3.5 w-3.5 text-muted" />
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="bg-transparent text-xs text-neutral-100 focus:outline-none"
              aria-label="Due date"
            />
          </label>
          <label className="inline-flex items-center gap-1.5 rounded-md border border-border bg-neutral-900 px-2 py-1.5">
            <Repeat className="h-3.5 w-3.5 text-muted" />
            <select
              value={recurrence}
              onChange={(e) =>
                setRecurrence(e.target.value as TodoRecurrence)
              }
              className="bg-transparent text-xs text-neutral-100 focus:outline-none"
              aria-label="Recurrence"
            >
              <option value="none">No repeat</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
            </select>
          </label>
        </div>
      </form>

      {!hasActiveDay ? <StartDayPrompt scope="today's todo tracking" /> : null}

      {projectsFailed ? (
        <p role="alert" className="text-sm text-rose-300">
          Projects couldn&apos;t load, so project todos can&apos;t be completed. Reload the
          page to try again.
        </p>
      ) : null}
      {error || toggleError ? (
        <div
          role="alert"
          aria-live="polite"
          className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300"
        >
          {error ?? toggleError}
        </div>
      ) : null}

      {rows === null ? (
        <div className="space-y-2">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-neutral-900/30 px-4 py-8 text-center">
          <p className="text-sm font-medium text-neutral-100">
            No todos yet.
          </p>
          <p className="mt-1 text-xs text-muted">
            Capture anything on your mind. Press Enter to add.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          <GroupedList
            title="Overdue"
            tone="overdue"
            items={grouped.overdue}
            today={today}
            hasActiveDay={hasActiveDay}
            projectNames={projectNames}
            togglingIds={togglingIds}
            onToggle={toggle}
            onRemove={remove}
            onSave={saveEdit}
          />
          <GroupedList
            title="Today"
            tone="today"
            items={grouped.todayItems}
            today={today}
            hasActiveDay={hasActiveDay}
            projectNames={projectNames}
            togglingIds={togglingIds}
            onToggle={toggle}
            onRemove={remove}
            onSave={saveEdit}
          />
          <GroupedList
            title="Upcoming"
            items={grouped.upcoming}
            today={today}
            hasActiveDay={hasActiveDay}
            projectNames={projectNames}
            togglingIds={togglingIds}
            onToggle={toggle}
            onRemove={remove}
            onSave={saveEdit}
          />
          <GroupedList
            title="No date"
            items={grouped.noDate}
            today={today}
            hasActiveDay={hasActiveDay}
            projectNames={projectNames}
            togglingIds={togglingIds}
            onToggle={toggle}
            onRemove={remove}
            onSave={saveEdit}
          />
          {grouped.done.length > 0 ? (
            <div>
              <SectionDivider label="Done" count={grouped.done.length} />
              <TodoList
                items={grouped.done}
                today={today}
                hasActiveDay={hasActiveDay}
                projectNames={projectNames}
                togglingIds={togglingIds}
                onToggle={toggle}
                onRemove={remove}
                onSave={saveEdit}
              />
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}

interface SaveFn {
  (
    row: Row,
    patch: { title: string; dueDate: string; recurrence: TodoRecurrence },
  ): Promise<void>;
}

function GroupedList({
  title,
  items,
  today,
  hasActiveDay,
  projectNames,
  togglingIds,
  tone,
  onToggle,
  onRemove,
  onSave,
}: {
  title: string;
  items: Row[];
  today: string;
  hasActiveDay: boolean;
  projectNames: Map<string, string>;
  togglingIds: ReadonlySet<string>;
  tone?: "overdue" | "today";
  onToggle: (r: Row) => void;
  onRemove: (r: Row) => void;
  onSave: SaveFn;
}) {
  if (items.length === 0) return null;
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <span
          className={
            tone === "overdue"
              ? "text-[10px] font-semibold uppercase tracking-[0.12em] text-red-300"
              : tone === "today"
                ? "text-[10px] font-semibold uppercase tracking-[0.12em] text-accent"
                : "text-[10px] font-semibold uppercase tracking-[0.12em] text-muted"
          }
        >
          {title}
        </span>
        <span className="text-[10px] text-muted">{items.length}</span>
      </div>
      <TodoList
        items={items}
        today={today}
        hasActiveDay={hasActiveDay}
        projectNames={projectNames}
        togglingIds={togglingIds}
        onToggle={onToggle}
        onRemove={onRemove}
        onSave={onSave}
      />
    </div>
  );
}

function SectionDivider({ label, count }: { label: string; count: number }) {
  return (
    <div className="mb-2 flex items-center gap-3 text-[10px] uppercase tracking-wide text-muted">
      <span>{label}</span>
      <span className="h-px flex-1 bg-border" />
      <span>{count}</span>
    </div>
  );
}

function TodoList({
  items,
  today,
  hasActiveDay,
  projectNames,
  togglingIds,
  onToggle,
  onRemove,
  onSave,
}: {
  items: Row[];
  today: string;
  hasActiveDay: boolean;
  projectNames: Map<string, string>;
  togglingIds: ReadonlySet<string>;
  onToggle: (r: Row) => void;
  onRemove: (r: Row) => void;
  onSave: SaveFn;
}) {
  if (items.length === 0) return null;
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-neutral-900/40">
      {items.map((row) => (
        <TodoRow
          key={row.id}
          row={row}
          today={today}
          hasActiveDay={hasActiveDay}
          projectName={
            row.data.projectId ? projectNames.get(row.data.projectId) : undefined
          }
          toggling={togglingIds.has(row.id)}
          onToggle={onToggle}
          onRemove={onRemove}
          onSave={onSave}
        />
      ))}
    </ul>
  );
}

function TodoRow({
  row,
  today,
  hasActiveDay,
  projectName,
  toggling,
  onToggle,
  onRemove,
  onSave,
}: {
  row: Row;
  today: string;
  hasActiveDay: boolean;
  projectName?: string;
  toggling: boolean;
  onToggle: (r: Row) => void;
  onRemove: (r: Row) => void;
  onSave: SaveFn;
}) {
  const [editing, setEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(row.data.title);
  const [draftDate, setDraftDate] = useState(row.data.dueDate ?? "");
  const [draftRec, setDraftRec] = useState<TodoRecurrence>(
    row.data.recurrence ?? "none",
  );
  const [saving, setSaving] = useState(false);

  const startEdit = () => {
    setDraftTitle(row.data.title);
    setDraftDate(row.data.dueDate ?? "");
    setDraftRec(row.data.recurrence ?? "none");
    setEditing(true);
  };

  const cancel = () => {
    setEditing(false);
  };

  const save = async () => {
    if (!draftTitle.trim()) return;
    setSaving(true);
    await onSave(row, {
      title: draftTitle,
      dueDate: draftDate,
      recurrence: draftRec,
    });
    setSaving(false);
    setEditing(false);
  };

  if (editing) {
    return (
      <li className="bg-neutral-900/60 px-3 py-3">
        <div className="space-y-2">
          <input
            type="text"
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            autoFocus
            className="h-10 w-full rounded-md border border-border bg-neutral-900 px-3 text-sm text-neutral-100 focus:border-accent focus:outline-none"
          />
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 rounded-md border border-border bg-neutral-900 px-2 py-1.5">
              <CalendarDays className="h-3.5 w-3.5 text-muted" />
              <input
                type="date"
                value={draftDate}
                onChange={(e) => setDraftDate(e.target.value)}
                className="bg-transparent text-xs text-neutral-100 focus:outline-none"
              />
              {draftDate ? (
                <button
                  type="button"
                  onClick={() => setDraftDate("")}
                  aria-label="Clear date"
                  className="text-muted hover:text-neutral-200"
                >
                  <X className="h-3 w-3" />
                </button>
              ) : null}
            </label>
            <label className="inline-flex items-center gap-1.5 rounded-md border border-border bg-neutral-900 px-2 py-1.5">
              <Repeat className="h-3.5 w-3.5 text-muted" />
              <select
                value={draftRec}
                onChange={(e) =>
                  setDraftRec(e.target.value as TodoRecurrence)
                }
                className="bg-transparent text-xs text-neutral-100 focus:outline-none"
              >
                <option value="none">No repeat</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
              </select>
            </label>
            <div className="ml-auto flex gap-1.5">
              <button
                type="button"
                onClick={cancel}
                className="h-8 rounded-md border border-border bg-neutral-900 px-3 text-xs text-muted hover:text-neutral-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={save}
                disabled={saving || !draftTitle.trim()}
                className="inline-flex h-8 items-center gap-1 rounded-md bg-accent px-3 text-xs font-semibold text-neutral-900 hover:brightness-110 disabled:opacity-50"
              >
                <Save className="h-3 w-3" />
                {saving ? "Saving…" : "Save"}
              </button>
            </div>
          </div>
        </div>
      </li>
    );
  }

  return (
    <li className="group flex items-center gap-3 px-3 py-3 transition-colors hover:bg-neutral-800/40">
      <button
        type="button"
        onClick={() => onToggle(row)}
        aria-label={row.data.done ? "Mark as not done" : "Mark as done"}
        disabled={!hasActiveDay}
        aria-disabled={toggling || undefined}
        title={!hasActiveDay ? "Start your day before completing todos" : undefined}
        className="shrink-0"
      >
        {row.data.done ? (
          <CheckCircle2 className="h-5 w-5 text-emerald-400" />
        ) : (
          <Circle className="h-5 w-5 text-muted transition-colors group-hover:text-neutral-200" />
        )}
      </button>
      <div
        onClick={() => {
          if (hasActiveDay) onToggle(row);
        }}
        className={clsx(
          "min-w-0 flex-1",
          hasActiveDay ? "cursor-pointer" : "cursor-default",
        )}
      >
        <div
          className={
            row.data.done
              ? "truncate text-sm text-muted line-through"
              : "truncate text-sm text-neutral-100"
          }
        >
          {row.data.title}
        </div>
        {(row.data.dueDate || row.data.recurrence || projectName) ? (
          <div className="mt-0.5 flex items-center gap-2 text-[10px] text-muted">
            {projectName ? (
              <span className="inline-flex min-w-0 items-center gap-1">
                <KanbanSquare className="h-3 w-3 shrink-0" />
                <span className="truncate">{projectName}</span>
              </span>
            ) : null}
            {row.data.dueDate ? (
              <span
                className={
                  !row.data.done && row.data.dueDate < today
                    ? "inline-flex items-center gap-1 text-red-300"
                    : "inline-flex items-center gap-1"
                }
              >
                <CalendarDays className="h-3 w-3" />
                {row.data.dueDate}
              </span>
            ) : null}
            {row.data.recurrence && row.data.recurrence !== "none" ? (
              <span className="inline-flex items-center gap-1">
                <Repeat className="h-3 w-3" />
                {row.data.recurrence}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          startEdit();
        }}
        aria-label="Edit todo"
        title="Edit"
        className="shrink-0 rounded-md p-1 text-muted opacity-60 transition-opacity hover:bg-neutral-800 hover:text-neutral-100 hover:opacity-100 focus-visible:opacity-100"
      >
        <Pencil className="h-4 w-4" />
      </button>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onRemove(row);
        }}
        aria-label="Delete todo"
        title="Delete"
        className="shrink-0 rounded-md p-1 text-muted opacity-60 transition-opacity hover:bg-red-500/10 hover:text-red-300 hover:opacity-100 focus-visible:opacity-100"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </li>
  );
}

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
  deleteDoc,
  deleteField,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  type FieldValue,
} from "firebase/firestore";
import { Pencil, Trash2 } from "lucide-react";

import StartDayPrompt from "@/components/day/StartDayPrompt";
import ExplainCard from "@/components/starters/ExplainCard";
import IdeaPicker, { ideasLeft } from "@/components/starters/IdeaPicker";
import RoutineIdeasCard from "@/components/starters/RoutineIdeasCard";
import TodoOptions from "@/components/todos/TodoOptions";
import Block from "@/components/ui/Block";
import Card, { CardSkeleton, InlineError } from "@/components/ui/Card";
import CheckRow from "@/components/ui/CheckRow";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { BLOCK_FIELD_CLASS, TextField } from "@/components/ui/Field";
import PageDialog, { PageDialogBody, PageDialogFooter } from "@/components/ui/PageDialog";
import RowMenu from "@/components/ui/RowMenu";
import { useUserData } from "@/lib/data/UserDataProvider";
import { useActiveDay } from "@/lib/day/ActiveDayProvider";
import { projectsPath, todoPath, todosPath } from "@/lib/db/paths";
import type { TodoDoc, TodoRecurrence } from "@/lib/db/types";
import { waitForWriteAcknowledgement } from "@/lib/db/writeAck";
import { lateLabel, shortDate } from "@/lib/today/dates";
import { setTodoDone, type ProjectRow } from "@/lib/todos/completion";
import { createTodo } from "@/lib/todos/create";
import { TODO_IDEAS } from "@/lib/todos/ideas";
import {
  BLUE_PRIMARY_BUTTON_CLASS,
  CARD_BUTTON_CLASS,
  QUIET_BUTTON_CLASS,
  SUBMIT_BUTTON_CLASS,
} from "@/lib/ui/heroStyles";
import { useGuardedAction } from "@/lib/ui/useGuardedAction";
import { useOnceTrue } from "@/lib/ui/useOnceTrue";
import { cn } from "@/lib/utils";

type Row = { id: string; data: TodoDoc };

const TODO_IDEA_ROWS = TODO_IDEAS.map((idea) => ({ ...idea, name: idea.title }));

const WHERE_TODOS_SHOW = [
  { term: "On Today", detail: "When they are due or late" },
  { term: "On Calendar", detail: "On their due date" },
  { term: "In a project", detail: "When you add them to a board" },
];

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

  const showsStarters = useOnceTrue(rows?.length === 0);
  const titles = useMemo(() => (rows ?? []).map(({ data }) => data.title), [rows]);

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
        await waitForWriteAcknowledgement(createTodo(uid, { title: t, dueDate, recurrence }));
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
        await waitForWriteAcknowledgement(deleteDoc(todoPath(uid, row.id)));
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to delete");
      }
    },
    [uid],
  );

  const [editing, setEditing] = useState<Row | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);

  const saveEdit = async (row: Row, edit: TodoEdit) => {
    if (!uid) return;
    const update: Record<string, string | FieldValue> = {
      title: edit.title.trim(),
      updatedAt: serverTimestamp(),
      dueDate: edit.dueDate || deleteField(),
      recurrence: edit.recurrence !== "none" ? edit.recurrence : deleteField(),
    };
    await waitForWriteAcknowledgement(updateDoc(todoPath(uid, row.id), update));
  };

  const groups: { id: string; title: string; items: Row[] }[] = [
    { id: "overdue", title: "Overdue", items: grouped.overdue },
    { id: "today", title: "Today", items: grouped.todayItems },
    { id: "upcoming", title: "Upcoming", items: grouped.upcoming },
    { id: "no-date", title: "No date", items: grouped.noDate },
    { id: "done", title: "Done", items: grouped.done },
  ];

  return (
    <div className="space-y-3">
      <Block labelledBy="add-todo-heading">
        <h2 id="add-todo-heading" className="text-xl font-semibold tracking-tight">
          What needs doing?
        </h2>
        {rows?.length === 0 ? (
          <p className="mt-1 text-sm text-[#c1d2da]">
            Write it down now. Sort out the date later.
          </p>
        ) : null}
        <form onSubmit={handleAdd} className="mt-4 space-y-3">
          <div className="flex gap-2">
            <input
              ref={inputRef}
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-label="New todo"
              placeholder="Add a todo"
              autoComplete="off"
              enterKeyHint="done"
              className={cn(BLOCK_FIELD_CLASS, "h-11 min-w-0 flex-1")}
            />
            <button
              type="submit"
              disabled={adding || title.trim().length === 0}
              className={BLUE_PRIMARY_BUTTON_CLASS}
            >
              {adding ? "Adding..." : "Add"}
            </button>
          </div>
          <TodoOptions
            dueDate={dueDate}
            recurrence={recurrence}
            onDueDateChange={setDueDate}
            onRecurrenceChange={setRecurrence}
            pillClassName={QUIET_BUTTON_CLASS}
          />
        </form>
      </Block>

      {!hasActiveDay ? <StartDayPrompt action="check off todos" /> : null}

      {projectsFailed ? (
        <p role="alert" className="text-sm text-rose-300">
          Projects couldn&apos;t load, so project todos can&apos;t be completed. Reload the
          page to try again.
        </p>
      ) : null}
      {error || toggleError ? (
        <p role="alert" className="text-sm text-rose-300">
          {error ?? toggleError}
        </p>
      ) : null}

      {rows === null ? (
        <CardSkeleton />
      ) : (
        groups.map((group) =>
          group.items.length > 0 ? (
            <TodoGroup
              key={group.id}
              {...group}
              today={today}
              canToggle={hasActiveDay}
              projectNames={projectNames}
              togglingIds={togglingIds}
              onToggle={toggle}
              onEdit={setEditing}
              onDelete={setDeleting}
            />
          ) : null,
        )
      )}

      {showsStarters && uid ? (
        <>
          <div className="flex flex-col gap-3 lg:flex-row [&>*]:min-w-0 [&>*]:flex-1">
            {ideasLeft(TODO_IDEA_ROWS, titles).length > 0 ? (
              <Card id="todo-ideas" title="Things people forget">
                <IdeaPicker
                  label="Todo ideas"
                  layout="rows"
                  ideas={TODO_IDEA_ROWS}
                  taken={titles}
                  onAdd={(idea) => createTodo(uid, idea)}
                />
              </Card>
            ) : null}
            <RoutineIdeasCard uid={uid} />
          </div>
          <ExplainCard id="where-todos-show" title="Where todos show up" items={WHERE_TODOS_SHOW} />
        </>
      ) : null}

      <EditTodoDialog
        todo={editing}
        onClose={() => setEditing(null)}
        onSave={saveEdit}
      />
      <ConfirmDialog
        open={deleting !== null}
        tone="danger"
        title={`Delete "${deleting?.data.title ?? ""}"?`}
        description="This can't be undone."
        confirmLabel="Delete"
        onConfirm={() => {
          if (deleting) void remove(deleting);
          setDeleting(null);
        }}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}

/** Finished todos pile up, so only the latest few show at first. */
const VISIBLE_DONE = 5;

function TodoGroup({
  id,
  title,
  items,
  today,
  canToggle,
  projectNames,
  togglingIds,
  onToggle,
  onEdit,
  onDelete,
}: {
  id: string;
  title: string;
  items: Row[];
  today: string;
  canToggle: boolean;
  projectNames: ReadonlyMap<string, string>;
  togglingIds: ReadonlySet<string>;
  onToggle: (row: Row) => void;
  onEdit: (row: Row) => void;
  onDelete: (row: Row) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const visible = id === "done" && !showAll ? items.slice(0, VISIBLE_DONE) : items;
  return (
    <Card
      id={`todos-${id}`}
      title={title}
      action={
        <span className="text-sm tabular-nums text-neutral-400">{items.length}</span>
      }
    >
      <ul className="divide-y divide-white/10">
        {visible.map((row) => (
          <li key={row.id} className="flex items-start gap-2 py-1">
            <div className="min-w-0 flex-1">
              <CheckRow
                label={row.data.title}
                checked={row.data.done}
                busy={togglingIds.has(row.id)}
                disabled={!canToggle}
                onToggle={() => onToggle(row)}
                detail={
                  <TodoDetail
                    todo={row.data}
                    today={today}
                    projectName={projectNames.get(row.data.projectId ?? "")}
                  />
                }
              />
            </div>
            <RowMenu
              name={row.data.title}
              actions={[
                { label: "Edit", Icon: Pencil, onSelect: () => onEdit(row), opensDialog: true },
                {
                  label: "Delete",
                  Icon: Trash2,
                  onSelect: () => onDelete(row),
                  opensDialog: true,
                  danger: true,
                },
              ]}
            />
          </li>
        ))}
      </ul>
      {visible.length < items.length ? (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className={`${CARD_BUTTON_CLASS} mt-2`}
        >
          Show {items.length - visible.length} more
        </button>
      ) : null}
    </Card>
  );
}

function TodoDetail({
  todo,
  today,
  projectName,
}: {
  todo: TodoDoc;
  today: string;
  projectName?: string;
}) {
  const isLate = !todo.done && Boolean(todo.dueDate) && todo.dueDate! < today;
  const parts = [
    // An open todo due today is already under "Today".
    todo.dueDate && (todo.done || todo.dueDate !== today) ? (
      <span key="date" className={isLate ? "text-rose-300" : undefined}>
        {isLate ? lateLabel(todo.dueDate, today) : shortDate(todo.dueDate)}
      </span>
    ) : null,
    todo.priority === "high" && !todo.done ? (
      <span key="priority" className="text-amber-300">
        High priority
      </span>
    ) : null,
    todo.recurrence && todo.recurrence !== "none" ? (
      <span key="repeat">Repeats {todo.recurrence}</span>
    ) : null,
    projectName ? (
      <span key="project" className="min-w-0 truncate">
        {projectName}
      </span>
    ) : null,
  ].filter(Boolean);
  if (parts.length === 0) return null;
  return <span className="flex flex-wrap gap-x-3">{parts}</span>;
}

interface TodoEdit {
  title: string;
  dueDate: string;
  recurrence: TodoRecurrence;
}

function EditTodoDialog({
  todo,
  onClose,
  onSave,
}: {
  /** Null while closed. */
  todo: Row | null;
  onClose: () => void;
  onSave: (row: Row, edit: TodoEdit) => Promise<void>;
}) {
  // Keeps the form in place while the closed dialog moves away.
  const lastTodo = useRef(todo);
  if (todo) lastTodo.current = todo;
  const shown = todo ?? lastTodo.current;
  return (
    <PageDialog
      open={todo !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Edit todo"
      description="Change what it says, when it is due, or how it repeats."
    >
      {shown ? <EditTodoForm todo={shown} onClose={onClose} onSave={onSave} /> : null}
    </PageDialog>
  );
}

function EditTodoForm({
  todo,
  onClose,
  onSave,
}: {
  todo: Row;
  onClose: () => void;
  onSave: (row: Row, edit: TodoEdit) => Promise<void>;
}) {
  const [edit, setEdit] = useState<TodoEdit>({
    title: todo.data.title,
    dueDate: todo.data.dueDate ?? "",
    recurrence: todo.data.recurrence ?? "none",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving || !edit.title.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await onSave(todo, edit);
      onClose();
    } catch {
      setError("Couldn't save that todo. Try again.");
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
      <PageDialogBody>
        <div className="space-y-4 pt-1">
          <TextField
            id="edit-todo-title"
            label="Todo"
            value={edit.title}
            onChange={(event) => setEdit({ ...edit, title: event.target.value })}
          />
          <TodoOptions
            dueDate={edit.dueDate}
            recurrence={edit.recurrence}
            onDueDateChange={(dueDate) => setEdit({ ...edit, dueDate })}
            onRecurrenceChange={(recurrence) => setEdit({ ...edit, recurrence })}
            pillClassName={CARD_BUTTON_CLASS}
          />
        </div>
      </PageDialogBody>
      <PageDialogFooter>
        <button
          type="submit"
          disabled={saving || !edit.title.trim()}
          className={`${SUBMIT_BUTTON_CLASS} w-full`}
        >
          {saving ? "Saving..." : "Save todo"}
        </button>
        <InlineError>{error}</InlineError>
      </PageDialogFooter>
    </form>
  );
}

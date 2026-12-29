"use client";

import { useState, type FormEvent, type ReactNode } from "react";

import { PROJECT_TYPES } from "@/components/projects/CreateProjectDialog";
import { InlineError } from "@/components/ui/Card";
import ChoiceGroup from "@/components/ui/ChoiceGroup";
import { SelectField, TextAreaField, TextField } from "@/components/ui/Field";
import PageDialog, { PageDialogBody, PageDialogFooter } from "@/components/ui/PageDialog";
import type {
  ProjectColumn,
  ProjectType,
  TodoPriority,
  TodoRecurrence,
} from "@/lib/db/types";
import type { TodoRow } from "@/lib/todos/completion";
import { SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";

/** Saves, then says why if it failed. Resolves to null once saved. */
export type Save<Value> = (value: Value) => Promise<string | null>;

export interface TodoDraft {
  title: string;
  note: string;
  dueDate: string;
  priority: TodoPriority | "none";
  recurrence: TodoRecurrence;
}

/** What a board dialog is open for. */
export type BoardDialog =
  | { kind: "add-todo"; columnId: string }
  | { kind: "edit-todo"; row: TodoRow }
  | { kind: "add-column" }
  | { kind: "rename-column"; column: ProjectColumn }
  | { kind: "edit-project"; name: string; type: ProjectType };

const TITLES: Record<BoardDialog["kind"], [title: string, description: string]> = {
  "add-todo": ["Add todo", "It also shows in Todos, and in Calendar when it has a date."],
  "edit-todo": ["Edit todo", "Changes show in Todos and Calendar too."],
  "add-column": ["Add column", "It goes at the end of the board."],
  "rename-column": ["Rename column", "Its todos stay where they are."],
  "edit-project": ["Edit project", "Change its name or type."],
};

export default function BoardDialogs({
  open,
  dialog,
  columns,
  onClose,
  onAddTodo,
  onSaveTodo,
  onAddColumn,
  onRenameColumn,
  onSaveProject,
}: {
  open: boolean;
  /** Kept while the dialog closes, so what it shows does not change. */
  dialog: BoardDialog | null;
  columns: ProjectColumn[];
  onClose: () => void;
  onAddTodo: (columnId: string, draft: TodoDraft) => Promise<string | null>;
  onSaveTodo: (row: TodoRow, draft: TodoDraft) => Promise<string | null>;
  onAddColumn: Save<string>;
  onRenameColumn: (columnId: string, name: string) => Promise<string | null>;
  onSaveProject: (name: string, type: ProjectType) => Promise<string | null>;
}) {
  if (!dialog) return null;
  const [title, description] = TITLES[dialog.kind];

  let form: ReactNode;
  if (dialog.kind === "add-todo") {
    form = (
      <TodoForm
        columns={columns}
        initialColumnId={dialog.columnId}
        onSave={onAddTodo}
        onClose={onClose}
      />
    );
  } else if (dialog.kind === "edit-todo") {
    form = (
      <TodoForm
        row={dialog.row}
        onSave={(_, draft) => onSaveTodo(dialog.row, draft)}
        onClose={onClose}
      />
    );
  } else if (dialog.kind === "edit-project") {
    form = <ProjectForm {...dialog} onSave={onSaveProject} onClose={onClose} />;
  } else {
    form = (
      <ColumnForm
        initialName={dialog.kind === "rename-column" ? dialog.column.name : ""}
        submitLabel={dialog.kind === "rename-column" ? "Save name" : "Add column"}
        onSave={(name) =>
          dialog.kind === "rename-column"
            ? onRenameColumn(dialog.column.id, name)
            : onAddColumn(name)
        }
        onClose={onClose}
      />
    );
  }

  return (
    <PageDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={title}
      description={description}
    >
      {form}
    </PageDialog>
  );
}

/** The parts every form here shares: saving once, closing, and showing why not. */
function FormShell({
  submitLabel,
  canSubmit,
  onSubmit,
  onClose,
  children,
}: {
  submitLabel: string;
  canSubmit: boolean;
  onSubmit: () => Promise<string | null>;
  onClose: () => void;
  children: ReactNode;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit || saving) return;
    setSaving(true);
    setError(null);
    const problem = await onSubmit();
    if (problem === null) {
      onClose();
      return;
    }
    setError(problem);
    setSaving(false);
  };
  return (
    <form onSubmit={(event) => void submit(event)} className="flex min-h-0 flex-1 flex-col">
      <PageDialogBody>
        <div className="space-y-4 pt-1">{children}</div>
      </PageDialogBody>
      <PageDialogFooter>
        <button
          type="submit"
          disabled={!canSubmit || saving}
          className={`${SUBMIT_BUTTON_CLASS} w-full`}
        >
          {saving ? "Saving..." : submitLabel}
        </button>
        <InlineError>{error}</InlineError>
      </PageDialogFooter>
    </form>
  );
}

function TodoForm({
  row,
  columns,
  initialColumnId = "",
  onSave,
  onClose,
}: {
  /** The todo to edit. Without one, a new todo is added. */
  row?: TodoRow;
  /** Columns to add to. An existing todo moves from its menu instead. */
  columns?: ProjectColumn[];
  initialColumnId?: string;
  onSave: (columnId: string, draft: TodoDraft) => Promise<string | null>;
  onClose: () => void;
}) {
  const [columnId, setColumnId] = useState(initialColumnId);
  const [draft, setDraft] = useState<TodoDraft>({
    title: row?.data.title ?? "",
    note: row?.data.note ?? "",
    dueDate: row?.data.dueDate ?? "",
    priority: row?.data.priority ?? "none",
    recurrence: row?.data.recurrence ?? "none",
  });
  const update = (patch: Partial<TodoDraft>) =>
    setDraft((current) => ({ ...current, ...patch }));
  return (
    <FormShell
      submitLabel={row ? "Save todo" : "Add todo"}
      canSubmit={draft.title.trim() !== ""}
      onSubmit={() => onSave(columnId, draft)}
      onClose={onClose}
    >
      <TextField
        id="todo-title"
        label="Title"
        required
        autoFocus
        value={draft.title}
        onChange={(event) => update({ title: event.target.value })}
      />
      {columns && columns.length > 1 ? (
        <SelectField
          id="todo-column"
          label="Column"
          value={columnId}
          onChange={(event) => setColumnId(event.target.value)}
        >
          {columns.map((column) => (
            <option key={column.id} value={column.id}>
              {column.name}
            </option>
          ))}
        </SelectField>
      ) : null}
      <TextField
        id="todo-due"
        label="Due date, optional"
        type="date"
        value={draft.dueDate}
        onChange={(event) => update({ dueDate: event.target.value })}
        className="cashflow-date-input [color-scheme:dark]"
      />
      <div className="grid grid-cols-2 gap-3">
        <SelectField
          id="todo-priority"
          label="Priority"
          value={draft.priority}
          onChange={(event) => update({ priority: event.target.value as TodoDraft["priority"] })}
        >
          <option value="none">None</option>
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high">High</option>
        </SelectField>
        <SelectField
          id="todo-repeat"
          label="Repeat"
          value={draft.recurrence}
          onChange={(event) => update({ recurrence: event.target.value as TodoRecurrence })}
        >
          <option value="none">No repeat</option>
          <option value="daily">Daily</option>
          <option value="weekly">Weekly</option>
        </SelectField>
      </div>
      <TextAreaField
        id="todo-note"
        label="Note, optional"
        value={draft.note}
        onChange={(event) => update({ note: event.target.value })}
      />
    </FormShell>
  );
}

function ColumnForm({
  initialName,
  submitLabel,
  onSave,
  onClose,
}: {
  initialName: string;
  submitLabel: string;
  onSave: Save<string>;
  onClose: () => void;
}) {
  const [name, setName] = useState(initialName);
  return (
    <FormShell
      submitLabel={submitLabel}
      canSubmit={name.trim() !== ""}
      onSubmit={() => onSave(name.trim())}
      onClose={onClose}
    >
      <TextField
        id="column-name"
        label="Name"
        required
        autoFocus
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
    </FormShell>
  );
}

function ProjectForm({
  name: initialName,
  type: initialType,
  onSave,
  onClose,
}: {
  name: string;
  type: ProjectType;
  onSave: (name: string, type: ProjectType) => Promise<string | null>;
  onClose: () => void;
}) {
  const [name, setName] = useState(initialName);
  const [type, setType] = useState(initialType);
  return (
    <FormShell
      submitLabel="Save project"
      canSubmit={name.trim() !== ""}
      onSubmit={() => onSave(name.trim(), type)}
      onClose={onClose}
    >
      <TextField
        id="edit-project-name"
        label="Name"
        required
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <ChoiceGroup label="Type" options={PROJECT_TYPES} value={type} onChange={setType} />
    </FormShell>
  );
}

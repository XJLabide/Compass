"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  addDoc,
  deleteDoc,
  deleteField,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
  type UpdateData,
} from "firebase/firestore";

import BoardDialogs, {
  type BoardDialog,
  type TodoDraft,
} from "@/components/projects/BoardDialogs";
import CreateProjectDialog, {
  newProjectDraft,
  type ProjectDraft,
} from "@/components/projects/CreateProjectDialog";
import ProjectBoard from "@/components/projects/ProjectBoard";
import ProjectList from "@/components/projects/ProjectList";
import { MOVE_NEEDS_DAY, type TodoToggle } from "@/components/projects/ProjectTodo";
import { CardSkeleton, InlineError } from "@/components/ui/Card";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import PageHeader from "@/components/ui/PageHeader";
import { useUserData } from "@/lib/data/UserDataProvider";
import { useActiveDay } from "@/lib/day/ActiveDayProvider";
import { projectPath, projectsPath, todoPath, todosPath } from "@/lib/db/paths";
import type { ProjectColumn, ProjectDoc, ProjectType, TodoDoc } from "@/lib/db/types";
import { waitForWriteAcknowledgement } from "@/lib/db/writeAck";
import {
  completedColumnId,
  defaultColumnId,
  makeColumnId,
  nextProjectOrder,
  orderedColumns,
  sortProjectTodos,
} from "@/lib/projects/kanban";
import { parseTechStack, sortProjects } from "@/lib/projects/progress";
import { PROJECT_STARTERS, type ProjectStarter } from "@/lib/projects/starters";
import { setTodoDone, stageTodoDone, type ProjectRow, type TodoRow } from "@/lib/todos/completion";
import { useGuardedAction } from "@/lib/ui/useGuardedAction";

/** Waits for a write, or for it to be safe on the device. Says what failed. */
async function save(write: Promise<unknown>, failure: string): Promise<string | null> {
  write.catch((err) => console.error(failure, err));
  try {
    await waitForWriteAcknowledgement(write);
    return null;
  } catch {
    return failure;
  }
}

type Confirming = { kind: "archive" | "delete"; project: ProjectRow } | { kind: "todo"; row: TodoRow };

export default function ProjectsPage() {
  const { uid } = useUserData();
  const router = useRouter();
  const { activeDate: today, actualDate, hasActiveDay, timezone } = useActiveDay();
  const [projects, setProjects] = useState<ProjectRow[] | null>(null);
  const [todos, setTodos] = useState<TodoRow[] | null>(null);
  const [activeProjectId, setActiveProjectId] = useState("");
  const [activeColumnId, setActiveColumnId] = useState("");
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createStarter, setCreateStarter] = useState<ProjectStarter>();
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [boardDialogOpen, setBoardDialogOpen] = useState(false);
  const [boardDialog, setBoardDialog] = useState<BoardDialog | null>(null);
  const [confirming, setConfirming] = useState<Confirming | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const [moveFailed, setMoveFailed] = useState<TodoToggle["failed"]>(null);
  const [toggledId, setToggledId] = useState<string | null>(null);
  const {
    busy: togglingIds,
    error: toggleError,
    run: runToggle,
  } = useGuardedAction("Couldn't update that todo. Try again.");

  useEffect(() => {
    if (!uid) return;
    const fail = (err: Error) => {
      console.error("Projects failed to load", err);
      setError("Couldn't load your projects. Reload the page to try again.");
    };
    const unsubProjects = onSnapshot(
      query(projectsPath(uid), orderBy("createdAt", "desc")),
      (snap) => setProjects(snap.docs.map((row) => ({ id: row.id, data: row.data() }))),
      fail,
    );
    const unsubTodos = onSnapshot(
      query(todosPath(uid), orderBy("createdAt", "desc")),
      (snap) =>
        setTodos(
          snap.docs.map((row) => ({
            id: row.id,
            // A todo just ticked here counts as finished now, also while offline.
            data: row.data({ serverTimestamps: "estimate" }),
          })),
        ),
      fail,
    );
    return () => {
      unsubProjects();
      unsubTodos();
    };
  }, [uid]);

  // Home links here with a board to start from. The link is used once, so going
  // back or reloading does not open the form again.
  const startId = useSearchParams().get("start");
  useEffect(() => {
    const starter = PROJECT_STARTERS.find(({ id }) => id === startId);
    if (!starter) return;
    setCreateName("");
    setCreateStarter(starter);
    setCreateOpen(true);
    router.replace("/projects");
  }, [startId, router]);

  const visibleProjects = useMemo(
    () => sortProjects((projects ?? []).filter((project) => !project.data.archived)),
    [projects],
  );
  const activeProject = visibleProjects.find((project) => project.id === activeProjectId);
  const activeColumns = useMemo(
    () => (activeProject ? orderedColumns(activeProject.data) : []),
    [activeProject],
  );
  const projectTodos = useMemo(
    () => sortProjectTodos((todos ?? []).filter((row) => row.data.projectId === activeProjectId)),
    [activeProjectId, todos],
  );
  const todosByColumn = useMemo(() => {
    const map = new Map<string, TodoRow[]>();
    for (const column of activeColumns) map.set(column.id, []);
    for (const row of projectTodos) {
      const columnId =
        row.data.projectColumnId && map.has(row.data.projectColumnId)
          ? row.data.projectColumnId
          : activeColumns[0]?.id;
      if (columnId) map.get(columnId)?.push(row);
    }
    return map;
  }, [activeColumns, projectTodos]);

  const shownColumnId = activeColumns.some((column) => column.id === activeColumnId)
    ? activeColumnId
    : (activeColumns[0]?.id ?? "");

  // The body scrolls, so a board opened from far down the list starts at its top.
  const openProject = useCallback((id: string) => {
    setActiveProjectId(id);
    setActiveColumnId("");
    setError(null);
    document.body.scrollTo({ top: 0 });
  }, []);

  async function createProject(draft: ProjectDraft) {
    if (!uid || creating) return;
    const name = draft.name.trim();
    const columns = draft.columns
      .map((column, index) => ({ ...column, name: column.name.trim(), order: index }))
      .filter((column) => column.name);
    if (!name || !columns.length) return;
    const payload: Record<string, unknown> = {
      name,
      type: draft.type,
      columns,
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    const description = draft.description.trim();
    const repositoryUrl = draft.repositoryUrl.trim();
    const techStack = parseTechStack(draft.techStackInput);
    const topic = draft.topic.trim();
    if (description) payload.description = description;
    if (draft.type === "content") {
      if (topic) payload.topic = topic;
      if (draft.contentPlatforms.length) payload.contentPlatforms = draft.contentPlatforms;
    } else {
      if (repositoryUrl) payload.repositoryUrl = repositoryUrl;
      if (techStack.length) payload.techStack = techStack;
    }
    setCreating(true);
    setCreateError(null);
    const ref = doc(projectsPath(uid));
    const batch = writeBatch(ref.firestore);
    batch.set(ref, payload as unknown as ProjectDoc);
    draft.todos.forEach((title, index) =>
      batch.set(doc(todosPath(uid)), {
        title,
        done: false,
        projectId: ref.id,
        projectColumnId: columns[0].id,
        projectOrder: (index + 1) * 1000,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      } as unknown as TodoDoc),
    );
    const problem = await save(
      batch.commit(),
      "Couldn't create that project. Try again.",
    );
    setCreating(false);
    setCreateError(problem);
    if (problem) return;
    setCreateOpen(false);
    openProject(ref.id);
  }

  const updateProject = (fields: UpdateData<ProjectDoc>, failure: string) => {
    if (!uid || !activeProject) return Promise.resolve(failure);
    return save(
      updateDoc(projectPath(uid, activeProject.id), { ...fields, updatedAt: serverTimestamp() }),
      failure,
    );
  };

  async function addColumn(name: string) {
    const next: ProjectColumn = { id: makeColumnId(name), name, order: activeColumns.length };
    const problem = await updateProject(
      { columns: [...activeColumns, next] },
      "Couldn't add that column. Try again.",
    );
    if (!problem) setActiveColumnId(next.id);
    return problem;
  }

  const renameColumn = (columnId: string, name: string) =>
    updateProject(
      {
        columns: activeColumns.map((column) =>
          column.id === columnId ? { ...column, name } : column,
        ),
      },
      "Couldn't rename that column. Try again.",
    );

  async function removeColumn(columnId: string) {
    if ((todosByColumn.get(columnId) ?? []).length > 0 || activeColumns.length <= 1) return;
    const columns = activeColumns
      .filter((column) => column.id !== columnId)
      .map((column, index) => ({ ...column, order: index }));
    setError(await updateProject({ columns }, "Couldn't delete that column. Try again."));
  }

  async function moveColumn(columnId: string, delta: -1 | 1) {
    const index = activeColumns.findIndex((column) => column.id === columnId);
    const nextIndex = index + delta;
    if (index < 0 || nextIndex < 0 || nextIndex >= activeColumns.length) return;
    const columns = [...activeColumns];
    const [column] = columns.splice(index, 1);
    columns.splice(nextIndex, 0, column);
    setError(
      await updateProject(
        { columns: columns.map((item, order) => ({ ...item, order })) },
        "Couldn't move that column. Try again.",
      ),
    );
  }

  async function addTodo(chosenColumnId: string, draft: TodoDraft) {
    const failure = "Couldn't add that todo. Try again.";
    if (!uid || !activeProject) return failure;
    const columnId = chosenColumnId || defaultColumnId(activeProject.data);
    const payload: Record<string, unknown> = {
      title: draft.title.trim(),
      done: false,
      projectId: activeProject.id,
      projectColumnId: columnId,
      projectOrder: nextProjectOrder(todosByColumn.get(columnId) ?? []),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (draft.note.trim()) payload.note = draft.note.trim();
    if (draft.dueDate) payload.dueDate = draft.dueDate;
    if (draft.priority !== "none") payload.priority = draft.priority;
    if (draft.recurrence !== "none") payload.recurrence = draft.recurrence;
    const problem = await save(
      addDoc(todosPath(uid), payload as unknown as TodoDoc),
      failure,
    );
    // Phones show one column, so go to the one it was added to.
    if (!problem) setActiveColumnId(columnId);
    return problem;
  }

  async function saveTodo(row: TodoRow, draft: TodoDraft) {
    const failure = "Couldn't save that todo. Try again.";
    if (!uid) return failure;
    const update: UpdateData<TodoDoc> = {
      title: draft.title.trim(),
      updatedAt: serverTimestamp(),
      note: draft.note.trim() || deleteField(),
      dueDate: draft.dueDate || deleteField(),
      priority: draft.priority !== "none" ? draft.priority : deleteField(),
      recurrence: draft.recurrence !== "none" ? draft.recurrence : deleteField(),
    };
    return save(updateDoc(todoPath(uid, row.id), update), failure);
  }

  async function moveTodo(row: TodoRow, targetColumnId: string, targetOrder?: number) {
    if (!uid || !activeProject) return;
    const rows = (todosByColumn.get(targetColumnId) ?? []).filter(
      (candidate) => candidate.id !== row.id,
    );
    const order = typeof targetOrder === "number" ? targetOrder : nextProjectOrder(rows);
    // The done column holds finished todos, so going in ticks it and coming out
    // reopens it, the same as its checkbox.
    const doneColumnId = completedColumnId(activeProject.data);
    const wasInDone = (todosByColumn.get(doneColumnId) ?? []).some(({ id }) => id === row.id);
    const goesInDone = targetColumnId === doneColumnId;
    const isDone = wasInDone === goesInDone ? row.data.done : goesInDone;
    const changesDone = isDone !== row.data.done;
    if (changesDone && !hasActiveDay) {
      setMoveFailed({ id: row.id, message: MOVE_NEEDS_DAY });
      return;
    }
    const ref = todoPath(uid, row.id);
    const batch = writeBatch(ref.firestore);
    if (changesDone) {
      stageTodoDone(
        batch,
        { uid, today, todos: todos ?? [], projects: projects ?? [] },
        row,
        isDone,
        { columnId: targetColumnId, order },
      );
    } else {
      batch.update(ref, {
        projectId: activeProject.id,
        projectColumnId: targetColumnId,
        projectOrder: order,
        updatedAt: serverTimestamp(),
      });
    }
    setMoveFailed(null);
    const problem = await save(batch.commit(), "Couldn't move that todo. Try again.");
    setMoveFailed(problem ? { id: row.id, message: problem } : null);
    if (!problem) setActiveColumnId(targetColumnId);
  }

  async function toggleTodo(row: TodoRow) {
    if (!uid || todos === null) return;
    setMoveFailed(null);
    setToggledId(row.id);
    await runToggle(row.id, () =>
      setTodoDone({ uid, today, todos, projects: projects ?? [] }, row, !row.data.done),
    );
  }

  /** Its todos stay in Todos, without the project. */
  async function deleteProject(userId: string, targetId: string) {
    const projectRef = projectPath(userId, targetId);
    const rowsToDetach = (todos ?? []).filter((row) => row.data.projectId === targetId);
    const chunkSize = 400;
    for (let index = 0; index <= rowsToDetach.length; index += chunkSize) {
      const isLast = index + chunkSize >= rowsToDetach.length;
      const chunk = rowsToDetach.slice(index, index + chunkSize);
      if (chunk.length === 0 && !isLast) continue;
      const batch = writeBatch(projectRef.firestore);
      for (const row of chunk) {
        batch.update(todoPath(userId, row.id), {
          projectId: deleteField(),
          projectColumnId: deleteField(),
          projectOrder: deleteField(),
          projectCompletedColumnId: deleteField(),
          updatedAt: serverTimestamp(),
        } as UpdateData<TodoDoc>);
      }
      if (isLast) batch.delete(projectRef);
      const problem = await save(batch.commit(), "Couldn't delete that project. Try again.");
      if (problem) return problem;
      if (isLast) break;
    }
    return null;
  }

  async function confirm() {
    if (!uid || !confirming || confirmBusy) return;
    setConfirmBusy(true);
    setConfirmError(null);
    const problem =
      confirming.kind === "todo"
        ? await save(
            deleteDoc(todoPath(uid, confirming.row.id)),
            "Couldn't delete that todo. Try again.",
          )
        : confirming.kind === "archive"
          ? await save(
              updateDoc(projectPath(uid, confirming.project.id), {
                archived: true,
                updatedAt: serverTimestamp(),
              }),
              "Couldn't archive that project. Try again.",
            )
          : await deleteProject(uid, confirming.project.id);
    setConfirmBusy(false);
    setConfirmError(problem);
    if (problem) return;
    if (confirming.kind !== "todo") setActiveProjectId("");
    setConfirming(null);
  }

  const ask = (next: Confirming) => {
    setConfirmError(null);
    setConfirming(next);
  };

  if (projects === null || todos === null) {
    return (
      <div className="space-y-6">
        <PageHeader title="Projects" />
        {error ? (
          <InlineError>{error}</InlineError>
        ) : (
          <div role="status">
            <span className="sr-only">Loading projects</span>
            <CardSkeleton />
          </div>
        )}
      </div>
    );
  }

  const toggle: TodoToggle = {
    onToggle: (row) => void toggleTodo(row),
    canToggle: hasActiveDay,
    busy: togglingIds,
    failed:
      moveFailed ?? (toggledId && toggleError ? { id: toggledId, message: toggleError } : null),
    today,
  };

  const { note, ...confirmLabels } = confirmText(confirming);

  return (
    <>
      {activeProject ? (
        <ProjectBoard
          key={activeProject.id}
          project={activeProject}
          columns={activeColumns}
          todos={projectTodos}
          todosByColumn={todosByColumn}
          activeColumnId={shownColumnId}
          toggle={toggle}
          error={error}
          onBack={() => openProject("")}
          onSelectColumn={setActiveColumnId}
          onOpenDialog={(dialog) => {
            setBoardDialog(dialog);
            setBoardDialogOpen(true);
          }}
          onMoveTodo={(row, columnId, order) => void moveTodo(row, columnId, order)}
          onDeleteTodo={(row) => ask({ kind: "todo", row })}
          onMoveColumn={(columnId, delta) => void moveColumn(columnId, delta)}
          onRemoveColumn={(columnId) => void removeColumn(columnId)}
          onArchive={() => ask({ kind: "archive", project: activeProject })}
          onDelete={() => ask({ kind: "delete", project: activeProject })}
        />
      ) : (
        <ProjectList
          projects={visibleProjects}
          todos={todos}
          toggle={toggle}
          error={error}
          actualDate={actualDate}
          timezone={timezone}
          creating={creating}
          createError={createOpen ? null : createError}
          onOpen={openProject}
          onCreate={(name) => void createProject(newProjectDraft(name))}
          onNewProject={(name = "", starter) => {
            setCreateName(name);
            setCreateStarter(starter);
            setCreateError(null);
            setCreateOpen(true);
          }}
        />
      )}

      <CreateProjectDialog
        open={createOpen}
        initialName={createName}
        starter={createStarter}
        saving={creating}
        error={createError}
        onClose={() => setCreateOpen(false)}
        onCreate={(draft) => void createProject(draft)}
      />
      <BoardDialogs
        open={boardDialogOpen}
        dialog={boardDialog}
        columns={activeColumns}
        onClose={() => setBoardDialogOpen(false)}
        onAddTodo={addTodo}
        onSaveTodo={saveTodo}
        onAddColumn={addColumn}
        onRenameColumn={renameColumn}
        onSaveProject={(name: string, type: ProjectType) =>
          updateProject({ name, type }, "Couldn't save that project. Try again.")
        }
      />
      <ConfirmDialog
        open={confirming !== null}
        {...confirmLabels}
        busy={confirmBusy}
        onConfirm={() => void confirm()}
        onCancel={() => setConfirming(null)}
      >
        <p className="break-words text-sm text-neutral-400">{note}</p>
        <InlineError>{confirmError}</InlineError>
      </ConfirmDialog>
    </>
  );
}

function confirmText(confirming: Confirming | null) {
  if (confirming?.kind === "archive") {
    return {
      title: `Archive "${confirming.project.data.name}"?`,
      note: "It leaves this list. Its todos stay saved. Compass can't bring an archived project back yet.",
      confirmLabel: "Archive",
      tone: "default" as const,
    };
  }
  if (confirming?.kind === "delete") {
    return {
      title: `Delete "${confirming.project.data.name}"?`,
      note: "The project and its board are removed for good. Its todos stay in Todos.",
      confirmLabel: "Delete project",
      tone: "danger" as const,
    };
  }
  const title = confirming?.kind === "todo" ? confirming.row.data.title : "";
  return {
    title: `Delete "${title}"?`,
    note: "It is removed from Todos too. This can't be undone.",
    confirmLabel: "Delete",
    tone: "danger" as const,
  };
}

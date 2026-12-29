"use client";

import { useState } from "react";
import {
  closestCorners,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { Archive, Columns3, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import clsx from "clsx";

import BoardColumn, { DraggedTodo, type ColumnActions } from "@/components/projects/BoardColumn";
import type { BoardDialog } from "@/components/projects/BoardDialogs";
import ProjectFacts, { hasProjectFacts } from "@/components/projects/ProjectFacts";
import type { TodoToggle } from "@/components/projects/ProjectTodo";
import Block from "@/components/ui/Block";
import Card, { CARD_LINK_CLASS, InlineError } from "@/components/ui/Card";
import PageHeader from "@/components/ui/PageHeader";
import PageTabs from "@/components/ui/PageTabs";
import RowMenu from "@/components/ui/RowMenu";
import type { ProjectColumn } from "@/lib/db/types";
import { orderBetween } from "@/lib/projects/kanban";
import { openTodosByNext, projectStats, projectTypeOf } from "@/lib/projects/progress";
import type { ProjectRow, TodoRow } from "@/lib/todos/completion";
import { BLUE_PRIMARY_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import { useMediaQuery } from "@/lib/ui/useMediaQuery";

export default function ProjectBoard({
  project,
  columns,
  todos,
  todosByColumn,
  activeColumnId,
  toggle,
  error,
  onBack,
  onSelectColumn,
  onOpenDialog,
  onMoveTodo,
  onDeleteTodo,
  onMoveColumn,
  onRemoveColumn,
  onArchive,
  onDelete,
}: {
  project: ProjectRow;
  columns: ProjectColumn[];
  todos: TodoRow[];
  todosByColumn: Map<string, TodoRow[]>;
  /** The column on screen on phones, which show one at a time. */
  activeColumnId: string;
  toggle: TodoToggle;
  error: string | null;
  onBack: () => void;
  onSelectColumn: (id: string) => void;
  onOpenDialog: (dialog: BoardDialog) => void;
  onMoveTodo: (row: TodoRow, columnId: string, order?: number) => void;
  onDeleteTodo: (row: TodoRow) => void;
  onMoveColumn: (columnId: string, delta: -1 | 1) => void;
  onRemoveColumn: (columnId: string) => void;
  onArchive: () => void;
  onDelete: () => void;
}) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const isWide = useMediaQuery("(min-width: 768px)");
  const hasMouse = useMediaQuery("(hover: hover) and (pointer: fine)");
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const { data } = project;
  const stats = projectStats(todos);
  const next = openTodosByNext(todos)[0];
  const dragging = todos.find((row) => row.id === draggingId);
  const hasFacts = hasProjectFacts(data);

  const handleDragEnd = (event: DragEndEvent) => {
    setDraggingId(null);
    const activeId = String(event.active.id);
    const overId = event.over ? String(event.over.id) : "";
    if (!activeId.startsWith("card-") || !overId) return;
    const todoId = activeId.replace("card-", "");
    const row = todos.find((item) => item.id === todoId);
    if (!row) return;

    if (overId.startsWith("column-")) {
      onMoveTodo(row, overId.replace("column-", ""));
      return;
    }

    if (!overId.startsWith("card-") || overId === activeId) return;
    const targetId = overId.replace("card-", "");
    const target = todos.find((item) => item.id === targetId);
    if (!target) return;
    const sourceColumnId = row.data.projectColumnId ?? columns[0]?.id ?? "";
    const targetColumnId = target.data.projectColumnId ?? columns[0]?.id ?? "";
    if (!targetColumnId) return;
    const targetRows = todosByColumn.get(targetColumnId) ?? [];
    const activeIndex = targetRows.findIndex((candidate) => candidate.id === row.id);
    const overIndex = targetRows.findIndex((candidate) => candidate.id === target.id);
    const shouldInsertAfter =
      sourceColumnId === targetColumnId &&
      activeIndex >= 0 &&
      overIndex >= 0 &&
      activeIndex < overIndex;
    const rows = targetRows.filter((candidate) => candidate.id !== row.id);
    const index = rows.findIndex((candidate) => candidate.id === target.id);
    const previous = shouldInsertAfter
      ? rows[index]?.data.projectOrder
      : rows[index - 1]?.data.projectOrder;
    const following = shouldInsertAfter
      ? rows[index + 1]?.data.projectOrder
      : rows[index]?.data.projectOrder;
    onMoveTodo(row, targetColumnId, orderBetween(previous, following));
  };

  const addTodo = (columnId: string) => onOpenDialog({ kind: "add-todo", columnId });
  const actions: ColumnActions = {
    onAddTodo: addTodo,
    onEditTodo: (row) => onOpenDialog({ kind: "edit-todo", row }),
    onDeleteTodo,
    onMoveTodo,
    onRename: (column) => onOpenDialog({ kind: "rename-column", column }),
    onMoveColumn,
    onRemoveColumn,
  };

  return (
    <div className="flex flex-col gap-3">
      <PageHeader
        title={data.name}
        note={
          <button type="button" onClick={onBack} className={CARD_LINK_CLASS}>
            Back to all projects
          </button>
        }
      >
        <RowMenu
          name={data.name}
          actions={[
            {
              label: "Edit project",
              Icon: Pencil,
              onSelect: () =>
                onOpenDialog({
                  kind: "edit-project",
                  name: data.name,
                  type: projectTypeOf(data),
                }),
              opensDialog: true,
            },
            {
              label: "Add column",
              Icon: Columns3,
              onSelect: () => onOpenDialog({ kind: "add-column" }),
              opensDialog: true,
            },
            { label: "Archive", Icon: Archive, onSelect: onArchive, opensDialog: true },
            {
              label: "Delete",
              Icon: Trash2,
              onSelect: onDelete,
              danger: true,
              opensDialog: true,
            },
          ]}
        />
      </PageHeader>
      <InlineError>{error}</InlineError>

      <div className={clsx("contents", hasFacts && "lg:grid lg:grid-cols-2 lg:gap-3")}>
        <Block labelledBy="board-heading">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-[min(100%,14rem)] flex-1">
              <h2
                id="board-heading"
                className="line-clamp-3 break-words text-xl font-semibold leading-tight tracking-tight"
              >
                {next
                  ? `Next: ${next.data.title}`
                  : stats.total > 0
                    ? "Everything here is done"
                    : "Add the first todo"}
              </h2>
              <p className="mt-1 text-sm tabular-nums text-[#c1d2da]">
                {projectTypeOf(data) === "content" ? "Content project" : "Dev project"}
                {stats.total > 0
                  ? `, ${stats.done} of ${stats.total} done (${stats.percent}%)`
                  : null}
              </p>
            </div>
            <button
              type="button"
              onClick={() => addTodo(isWide ? (columns[0]?.id ?? "") : activeColumnId)}
              className={BLUE_PRIMARY_BUTTON_CLASS}
            >
              <Plus aria-hidden="true" className="h-4 w-4" />
              Add todo
            </button>
          </div>
          {toggle.canToggle || stats.open === 0 ? null : (
            <p className="mt-3 text-sm text-amber-200">
              <Link
                href="/today"
                className="inline-flex min-h-11 items-center underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
              >
                Start your day to tick todos
              </Link>
            </p>
          )}
        </Block>
        {hasFacts ? (
          <div className="order-last lg:order-none">
            <Card id="about" title="About">
              <ProjectFacts project={data} />
            </Card>
          </div>
        ) : null}
      </div>

      {isWide ? null : (
        <PageTabs
          label="Columns"
          tabs={columns.map(({ id, name }) => ({
            id,
            label: `${name} ${todosByColumn.get(id)?.length ?? 0}`,
          }))}
          active={activeColumnId}
          onChange={onSelectColumn}
        />
      )}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={({ active }) => {
          const id = String(active.id);
          setDraggingId(id.startsWith("card-") ? id.replace("card-", "") : null);
        }}
        onDragEnd={handleDragEnd}
        onDragCancel={() => setDraggingId(null)}
      >
        <div className="-m-1 p-1 md:flex md:items-start md:gap-3 md:overflow-x-auto">
          {columns
            .filter((column) => isWide || column.id === activeColumnId)
            .map((column) => (
              <BoardColumn
                key={column.id}
                column={column}
                columns={columns}
                rows={todosByColumn.get(column.id) ?? []}
                toggle={toggle}
                actions={actions}
                canDragTile={hasMouse}
              />
            ))}
        </div>
        <DragOverlay>{dragging ? <DraggedTodo row={dragging} /> : null}</DragOverlay>
      </DndContext>
    </div>
  );
}

"use client";

import { useDroppable } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowLeft, ArrowRight, ArrowRightLeft, GripVertical, Pencil, Plus, Trash2 } from "lucide-react";
import clsx from "clsx";

import ProjectTodo, { type TodoToggle } from "@/components/projects/ProjectTodo";
import RowMenu from "@/components/ui/RowMenu";
import type { ProjectColumn } from "@/lib/db/types";
import type { TodoRow } from "@/lib/todos/completion";
import { CARD_BUTTON_CLASS } from "@/lib/ui/heroStyles";

export interface ColumnActions {
  onAddTodo: (columnId: string) => void;
  onEditTodo: (row: TodoRow) => void;
  onDeleteTodo: (row: TodoRow) => void;
  onMoveTodo: (row: TodoRow, columnId: string) => void;
  onRename: (column: ProjectColumn) => void;
  onMoveColumn: (columnId: string, delta: -1 | 1) => void;
  onRemoveColumn: (columnId: string) => void;
}

const TILE_CLASS = "flex items-start gap-1 rounded-xl bg-[#242427] px-2 py-1";

export default function BoardColumn({
  column,
  columns,
  rows,
  toggle,
  actions,
  canDragTile,
}: {
  column: ProjectColumn;
  /** Every column, in order, to move things between. */
  columns: ProjectColumn[];
  rows: TodoRow[];
  toggle: TodoToggle;
  actions: ColumnActions;
  /** With a mouse the whole todo drags. With a finger only its handle does. */
  canDragTile: boolean;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `column-${column.id}` });
  const index = columns.findIndex((other) => other.id === column.id);
  return (
    <section
      ref={setNodeRef}
      aria-label={column.name}
      className={clsx(
        "min-w-0 rounded-2xl bg-[#18181a] p-3 md:min-w-[17rem] md:flex-1",
        isOver && "outline outline-2 outline-accent",
      )}
    >
      <div className="flex min-h-11 items-center gap-2 pl-1">
        <h2 className="line-clamp-2 min-w-0 flex-1 break-words text-base font-semibold text-white">
          {column.name}
        </h2>
        <span className="text-sm tabular-nums text-neutral-400">{rows.length}</span>
        <RowMenu
          name={`${column.name} column`}
          actions={[
            {
              label: "Rename",
              Icon: Pencil,
              onSelect: () => actions.onRename(column),
              opensDialog: true,
            },
            {
              label: "Move left",
              Icon: ArrowLeft,
              onSelect: () => actions.onMoveColumn(column.id, -1),
              disabled: index <= 0,
            },
            {
              label: "Move right",
              Icon: ArrowRight,
              onSelect: () => actions.onMoveColumn(column.id, 1),
              disabled: index >= columns.length - 1,
            },
            {
              label: rows.length > 0 ? "Delete once empty" : "Delete column",
              Icon: Trash2,
              onSelect: () => actions.onRemoveColumn(column.id),
              disabled: rows.length > 0 || columns.length <= 1,
              danger: true,
            },
          ]}
        />
      </div>
      <SortableContext
        items={rows.map((row) => `card-${row.id}`)}
        strategy={verticalListSortingStrategy}
      >
        {rows.length > 0 ? (
          <ul className="mt-1 space-y-2 md:-mx-1 md:max-h-[65dvh] md:overflow-y-auto md:px-1">
            {rows.map((row) => (
              <BoardTodo
                key={row.id}
                row={row}
                columnId={column.id}
                columns={columns}
                toggle={toggle}
                actions={actions}
                canDragTile={canDragTile}
              />
            ))}
          </ul>
        ) : (
          <p className="px-1 py-2 text-sm text-neutral-400">Nothing here yet.</p>
        )}
      </SortableContext>
      <button
        type="button"
        aria-label={`Add todo to ${column.name}`}
        onClick={() => actions.onAddTodo(column.id)}
        className={`${CARD_BUTTON_CLASS} mt-3 w-full`}
      >
        <Plus aria-hidden="true" className="h-4 w-4" />
        Add todo
      </button>
    </section>
  );
}

function BoardTodo({
  row,
  columnId,
  columns,
  toggle,
  actions,
  canDragTile,
}: {
  row: TodoRow;
  columnId: string;
  columns: ProjectColumn[];
  toggle: TodoToggle;
  actions: ColumnActions;
  canDragTile: boolean;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: `card-${row.id}`, data: { columnId: row.data.projectColumnId } });
  return (
    <li
      ref={setNodeRef}
      {...(canDragTile ? listeners : undefined)}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={clsx(TILE_CLASS, canDragTile && "cursor-grab", isDragging && "opacity-40")}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        {...attributes}
        {...listeners}
        aria-label={`Drag ${row.data.title}`}
        className="-ml-1 mr-1 flex h-11 w-7 shrink-0 cursor-grab touch-none items-center justify-center rounded-lg text-neutral-400 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
      >
        <GripVertical aria-hidden="true" className="h-4 w-4" />
      </button>
      <ProjectTodo row={row} toggle={toggle} showNote />
      <div className="-mr-1">
        <RowMenu
          name={row.data.title}
          actions={[
            {
              label: "Edit",
              Icon: Pencil,
              onSelect: () => actions.onEditTodo(row),
              opensDialog: true,
            },
            ...columns
              .filter((column) => column.id !== columnId)
              .map((column) => ({
                label: `Move to ${column.name}`,
                Icon: ArrowRightLeft,
                onSelect: () => actions.onMoveTodo(row, column.id),
              })),
            {
              label: "Delete",
              Icon: Trash2,
              onSelect: () => actions.onDeleteTodo(row),
              danger: true,
              opensDialog: true,
            },
          ]}
        />
      </div>
    </li>
  );
}

/** What follows the pointer while a todo is dragged. */
export function DraggedTodo({ row }: { row: TodoRow }) {
  return (
    <div className="flex min-h-14 items-center gap-2 rounded-xl bg-[#343438] px-3 py-2 text-sm text-neutral-100 shadow-2xl">
      <GripVertical aria-hidden="true" className="h-4 w-4 shrink-0 text-neutral-400" />
      <span className="line-clamp-2 break-words">{row.data.title}</span>
    </div>
  );
}

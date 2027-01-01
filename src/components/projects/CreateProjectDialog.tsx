"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";

import { platformLabel, PlatformLogo } from "@/components/projects/ProjectBranding";
import { InlineError } from "@/components/ui/Card";
import Choice from "@/components/ui/Choice";
import ChoiceGroup from "@/components/ui/ChoiceGroup";
import { FIELD_CLASS, FIELD_LABEL_CLASS, TextAreaField, TextField } from "@/components/ui/Field";
import PageDialog, { PageDialogBody, PageDialogFooter } from "@/components/ui/PageDialog";
import type { ProjectColumn, ProjectContentPlatform, ProjectType } from "@/lib/db/types";
import { DEFAULT_PROJECT_COLUMNS, makeColumnId } from "@/lib/projects/kanban";
import { PROJECT_STARTERS, type ProjectStarter } from "@/lib/projects/starters";
import { CARD_BUTTON_CLASS, SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";

export interface ProjectDraft {
  name: string;
  type: ProjectType;
  description: string;
  repositoryUrl: string;
  techStackInput: string;
  topic: string;
  contentPlatforms: ProjectContentPlatform[];
  columns: ProjectColumn[];
  /** Titles of the todos to add to its first column. */
  todos: readonly string[];
}

export function newProjectDraft(name = "", starter?: ProjectStarter): ProjectDraft {
  return {
    name: name.trim() ? name : (starter?.name ?? ""),
    type: starter?.type ?? "dev",
    todos: starter?.todos ?? [],
    description: "",
    repositoryUrl: "",
    techStackInput: "",
    topic: "",
    contentPlatforms: [],
    columns: DEFAULT_PROJECT_COLUMNS.map((column) => ({ ...column })),
  };
}

export const PROJECT_TYPES: readonly { id: ProjectType; label: string }[] = [
  { id: "dev", label: "Dev" },
  { id: "content", label: "Content" },
];
const PLATFORMS: ProjectContentPlatform[] = [
  "youtube",
  "tiktok",
  "instagram",
  "x",
  "blog",
  "newsletter",
  "podcast",
];
const STARTS = [
  { id: "empty", label: "Empty board" },
  ...PROJECT_STARTERS.map(({ id, name }) => ({ id, label: name })),
] as const;
type StartId = (typeof STARTS)[number]["id"];
const MAX_COLUMNS = 12;
const ICON_BUTTON_CLASS =
  "flex h-11 w-10 shrink-0 items-center justify-center rounded-full text-neutral-300 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-40";

export default function CreateProjectDialog({
  open,
  initialName,
  starter,
  saving,
  error,
  onClose,
  onCreate,
}: {
  open: boolean;
  initialName: string;
  starter?: ProjectStarter;
  saving: boolean;
  error: string | null;
  onClose: () => void;
  onCreate: (draft: ProjectDraft) => void;
}) {
  return (
    <PageDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !saving) onClose();
      }}
      title="New project"
      description="Only a name is needed. The board is ready to use as it is."
    >
      <CreateForm
        initialName={initialName}
        starter={starter}
        saving={saving}
        error={error}
        onCreate={onCreate}
      />
    </PageDialog>
  );
}

function CreateForm({
  initialName,
  starter,
  saving,
  error,
  onCreate,
}: {
  initialName: string;
  starter?: ProjectStarter;
  saving: boolean;
  error: string | null;
  onCreate: (draft: ProjectDraft) => void;
}) {
  const [draft, setDraft] = useState(() => newProjectDraft(initialName, starter));
  const [start, setStart] = useState<StartId>(starter?.id ?? "empty");
  const update = (patch: Partial<ProjectDraft>) =>
    setDraft((current) => ({ ...current, ...patch }));
  const chooseStart = (id: StartId) => {
    const previous = PROJECT_STARTERS.find((other) => other.id === start);
    const next = PROJECT_STARTERS.find((other) => other.id === id);
    setStart(id);
    update({
      todos: next?.todos ?? [],
      // A name that was typed stays. One that came with a board changes with it.
      ...(!draft.name.trim() || draft.name === previous?.name ? { name: next?.name ?? "" } : {}),
      ...(next ? { type: next.type } : {}),
    });
  };
  const { columns } = draft;
  const setColumns = (next: ProjectColumn[]) =>
    update({ columns: next.map((column, order) => ({ ...column, order })) });
  const moveColumn = (index: number, delta: -1 | 1) => {
    const next = [...columns];
    const [column] = next.splice(index, 1);
    next.splice(index + delta, 0, column);
    setColumns(next);
  };
  const canSubmit =
    !saving && draft.name.trim() !== "" && columns.some((column) => column.name.trim() !== "");

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (canSubmit) onCreate(draft);
      }}
      className="flex min-h-0 flex-1 flex-col"
    >
      <PageDialogBody>
        <div className="space-y-4 pt-1">
          <TextField
            id="project-name"
            label="Name"
            required
            autoFocus
            value={draft.name}
            onChange={(event) => update({ name: event.target.value })}
          />
          <ChoiceGroup label="Start with" options={STARTS} value={start} onChange={chooseStart} />
          {draft.todos.length > 0 ? (
            <p className="text-sm text-neutral-400">
              Adds {draft.todos.length} todos: {draft.todos.join(", ")}.
            </p>
          ) : null}
          <ChoiceGroup
            label="Type"
            options={PROJECT_TYPES}
            value={draft.type}
            onChange={(type) => update({ type })}
          />
          <TextAreaField
            id="project-description"
            label="Description, optional"
            value={draft.description}
            onChange={(event) => update({ description: event.target.value })}
          />
          {draft.type === "content" ? (
            <>
              <TextField
                id="project-topic"
                label="Topic, optional"
                placeholder="e.g. Productivity"
                value={draft.topic}
                onChange={(event) => update({ topic: event.target.value })}
              />
              <div role="group" aria-label="Platforms" className="space-y-2">
                <p aria-hidden="true" className={FIELD_LABEL_CLASS}>
                  Platforms
                </p>
                <div className="flex flex-wrap gap-2">
                  {PLATFORMS.map((platform) => {
                    const isSelected = draft.contentPlatforms.includes(platform);
                    return (
                      <Choice
                        key={platform}
                        selected={isSelected}
                        onClick={() =>
                          update({
                            contentPlatforms: isSelected
                              ? draft.contentPlatforms.filter((other) => other !== platform)
                              : [...draft.contentPlatforms, platform],
                          })
                        }
                        className="inline-flex items-center gap-2"
                      >
                        {isSelected ? null : (
                          <PlatformLogo platform={platform} className="flex h-4 w-4 shrink-0" />
                        )}
                        {platformLabel(platform)}
                      </Choice>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            <>
              <TextField
                id="project-repository"
                label="Repository link, optional"
                inputMode="url"
                placeholder="https://github.com/..."
                value={draft.repositoryUrl}
                onChange={(event) => update({ repositoryUrl: event.target.value })}
              />
              <TextField
                id="project-stack"
                label="Tech stack, optional"
                placeholder="Next.js, Firebase, Tailwind"
                value={draft.techStackInput}
                onChange={(event) => update({ techStackInput: event.target.value })}
              />
            </>
          )}

          <div role="group" aria-label="Board columns" className="space-y-2">
            <p aria-hidden="true" className={FIELD_LABEL_CLASS}>
              Board columns
            </p>
            {columns.map((column, index) => (
              <div key={column.id} className="flex items-center">
                <input
                  aria-label={`Column ${index + 1}`}
                  autoComplete="off"
                  value={column.name}
                  onChange={(event) =>
                    setColumns(
                      columns.map((other) =>
                        other.id === column.id ? { ...other, name: event.target.value } : other,
                      ),
                    )
                  }
                  className={`${FIELD_CLASS} mr-1 h-11 min-w-0 flex-1`}
                />
                <button
                  type="button"
                  aria-label={`Move ${column.name} earlier`}
                  disabled={index === 0}
                  onClick={() => moveColumn(index, -1)}
                  className={ICON_BUTTON_CLASS}
                >
                  <ArrowUp aria-hidden="true" className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label={`Move ${column.name} later`}
                  disabled={index === columns.length - 1}
                  onClick={() => moveColumn(index, 1)}
                  className={ICON_BUTTON_CLASS}
                >
                  <ArrowDown aria-hidden="true" className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label={`Remove ${column.name}`}
                  disabled={columns.length <= 1}
                  onClick={() => setColumns(columns.filter((other) => other.id !== column.id))}
                  className={ICON_BUTTON_CLASS}
                >
                  <Trash2 aria-hidden="true" className="h-4 w-4" />
                </button>
              </div>
            ))}
            <button
              type="button"
              disabled={columns.length >= MAX_COLUMNS}
              onClick={() =>
                setColumns([
                  ...columns,
                  { id: makeColumnId("Column"), name: "Column", order: columns.length },
                ])
              }
              className={CARD_BUTTON_CLASS}
            >
              <Plus aria-hidden="true" className="h-4 w-4" />
              Add column
            </button>
          </div>
        </div>
      </PageDialogBody>
      <PageDialogFooter>
        <button type="submit" disabled={!canSubmit} className={`${SUBMIT_BUTTON_CLASS} w-full`}>
          {saving ? "Creating..." : "Create project"}
        </button>
        <InlineError>{error}</InlineError>
      </PageDialogFooter>
    </form>
  );
}

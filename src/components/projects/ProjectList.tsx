"use client";

import { useMemo, useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import clsx from "clsx";

import { platformLabel, projectTypeLabel } from "@/components/projects/ProjectBranding";
import ProjectFacts, { hasProjectFacts } from "@/components/projects/ProjectFacts";
import ProgressCards from "@/components/projects/ProgressCards";
import ProjectTodo, { type TodoToggle } from "@/components/projects/ProjectTodo";
import Block, { BLOCK_STATEMENT_CLASS } from "@/components/ui/Block";
import Card, { CARD_LINK_CLASS, InlineError } from "@/components/ui/Card";
import { BLOCK_FIELD_CLASS, FIELD_CLASS } from "@/components/ui/Field";
import MeterRow from "@/components/ui/MeterRow";
import PageHeader from "@/components/ui/PageHeader";
import PageTabs from "@/components/ui/PageTabs";
import type { ProjectType } from "@/lib/db/types";
import { countLabel } from "@/lib/fitness/format";
import {
  dueSoon,
  finishedByDay,
  finishedLately,
  openTodosByNext,
  projectStats,
  projectTypeOf,
} from "@/lib/projects/progress";
import { PROJECT_STARTERS, type ProjectStarter } from "@/lib/projects/starters";
import type { ProjectRow, TodoRow } from "@/lib/todos/completion";
import {
  BLUE_PRIMARY_BUTTON_CLASS,
  CARD_BUTTON_CLASS,
  QUIET_BUTTON_CLASS,
} from "@/lib/ui/heroStyles";

type TypeFilter = "all" | ProjectType;
const FILTERS: readonly { id: TypeFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "dev", label: "Dev" },
  { id: "content", label: "Content" },
];
const TYPE_NAMES: Record<ProjectType, string> = { dev: "Dev", content: "Content" };
const PROJECT_GIVES = [
  ["A board", "Move todos from open to done"],
  ["Dates on your calendar", "Todos with a due date show up there"],
  ["Progress on Home", "See what is moving"],
] as const;
/** Open todos listed on each project's card. */
const TODOS_ON_CARD = 2;
/** As many columns as fit, and always the full width. */
const CARD_GRID_CLASS = "grid gap-3 md:grid-cols-[repeat(auto-fit,minmax(18rem,1fr))]";

function matches({ data }: ProjectRow, term: string): boolean {
  return [
    data.name,
    data.description ?? "",
    data.repositoryUrl ?? "",
    data.topic ?? "",
    ...(data.techStack ?? []),
    ...(data.contentPlatforms ?? []).map(platformLabel),
    projectTypeLabel(projectTypeOf(data)),
  ]
    .join(" ")
    .toLowerCase()
    .includes(term);
}

export default function ProjectList({
  projects,
  todos,
  toggle,
  error,
  actualDate,
  timezone,
  creating,
  createError,
  onOpen,
  onCreate,
  onNewProject,
}: {
  projects: ProjectRow[];
  todos: TodoRow[];
  toggle: TodoToggle;
  error: string | null;
  /** The date on the calendar, which can be after the day that is open. */
  actualDate: string;
  timezone: string;
  creating: boolean;
  createError: string | null;
  onOpen: (id: string) => void;
  /** Creates a project from a name alone. */
  onCreate: (name: string) => void;
  /** Opens the full form, with whatever was typed as its name. */
  onNewProject: (name?: string, starter?: ProjectStarter) => void;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<TypeFilter>("all");
  const [firstName, setFirstName] = useState("");

  const cards = useMemo(() => {
    const term = search.trim().toLowerCase();
    return projects
      .filter(
        (project) =>
          (filter === "all" || projectTypeOf(project.data) === filter) && matches(project, term),
      )
      .map((project) => {
        const own = todos.filter((row) => row.data.projectId === project.id);
        return { project, stats: projectStats(own), next: openTodosByNext(own) };
      });
  }, [projects, todos, search, filter]);

  const progress = useMemo(() => {
    const projectNames = new Map(cards.map(({ project }) => [project.id, project.data.name]));
    const shown = todos.filter((row) => projectNames.has(row.data.projectId ?? ""));
    const due = dueSoon(shown, toggle.today);
    const finished = finishedLately(shown, actualDate, timezone);
    return {
      projectNames,
      // One project's own card already lists its first ones.
      due: cards.length > 1 || due.length > TODOS_ON_CARD ? due : [],
      finished,
      week: finishedByDay(finished, actualDate),
    };
  }, [cards, todos, toggle.today, actualDate, timezone]);

  if (projects.length === 0) {
    return (
      <div className="space-y-3">
        <div className="pb-3">
          <PageHeader title="Projects" />
        </div>
        <InlineError>{error}</InlineError>
        <FirstProject
          name={firstName}
          onNameChange={setFirstName}
          saving={creating}
          error={createError}
          onCreate={onCreate}
          onMore={onNewProject}
        />
        <h2 className="pt-3 text-xl font-semibold text-white">Or start from a board</h2>
        <div className={CARD_GRID_CLASS}>
          {PROJECT_STARTERS.map((starter) => (
            <Card key={starter.id} id={`starter-${starter.id}`} title={starter.name}>
              <p className="text-sm text-neutral-400">{TYPE_NAMES[starter.type]}</p>
              <ul className="mt-1 divide-y divide-white/10 text-sm text-neutral-100">
                {starter.todos.map((title) => (
                  <li key={title} className="py-2.5">
                    {title}
                  </li>
                ))}
              </ul>
              <button
                type="button"
                aria-label={`Use the ${starter.name} board`}
                onClick={() => onNewProject(firstName, starter)}
                className={`${CARD_BUTTON_CLASS} mt-2`}
              >
                Use this board
              </button>
            </Card>
          ))}
        </div>
        <Card id="project-gives" title="What a project gives you">
          <ul className="grid gap-4 text-sm md:grid-cols-3">
            {PROJECT_GIVES.map(([title, detail]) => (
              <li key={title}>
                <p className="font-medium text-neutral-100">{title}</p>
                <p className="text-neutral-400">{detail}</p>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    );
  }

  const total = cards.reduce((sum, { stats }) => sum + stats.total, 0);
  const done = cards.reduce((sum, { stats }) => sum + stats.done, 0);

  return (
    <div className="space-y-3">
      <PageHeader title="Projects" />
      <div className="pb-2">
        <PageTabs label="Project type" tabs={FILTERS} active={filter} onChange={setFilter} />
      </div>
      <InlineError>{error}</InlineError>
      <NextBlock projects={projects} todos={todos} onNewProject={() => onNewProject()} />

      <div className="flex flex-col gap-2 py-2 md:flex-row md:items-center md:gap-4">
        <input
          type="search"
          aria-label="Search projects"
          placeholder="Search projects"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className={`${FIELD_CLASS} h-11 md:max-w-sm`}
        />
        <p role="status" className="text-sm tabular-nums text-neutral-400">
          {countLabel(cards.length, "project")}
          {total > 0
            ? `, ${done} of ${countLabel(total, "todo")} done (${Math.round((done / total) * 100)}%)`
            : null}
        </p>
      </div>

      {cards.length === 0 ? (
        <p className="text-sm text-neutral-400">
          {search.trim() ? "No project matches that." : `No ${filter} projects yet.`}
        </p>
      ) : (
        <div className={CARD_GRID_CLASS}>
          {cards.map(({ project, stats, next }) => (
            <Card
              key={project.id}
              id={`project-${project.id}`}
              title={project.data.name}
              action={
                <button
                  type="button"
                  aria-label={`Open ${project.data.name} board`}
                  onClick={() => onOpen(project.id)}
                  className={clsx(CARD_LINK_CLASS, "shrink-0")}
                >
                  Open board
                </button>
              }
            >
              <p className="text-sm text-neutral-400">{TYPE_NAMES[projectTypeOf(project.data)]}</p>
              <div className="mt-3">
                {stats.total > 0 ? (
                  <MeterRow
                    label={`${stats.done} of ${stats.total} done`}
                    value={`${stats.percent}%`}
                    share={stats.done / stats.total}
                  />
                ) : (
                  <p className="text-sm text-neutral-400">No todos on its board yet.</p>
                )}
              </div>
              {next.length > 0 ? (
                <ul aria-label="Next todos" className="mt-2 divide-y divide-white/10">
                  {next.slice(0, TODOS_ON_CARD).map((row) => (
                    <li key={row.id} className="py-0.5">
                      <ProjectTodo row={row} toggle={toggle} />
                    </li>
                  ))}
                </ul>
              ) : null}
              {hasProjectFacts(project.data) ? (
                <div className="mt-3 border-t border-white/10 pt-3">
                  <ProjectFacts project={project.data} />
                </div>
              ) : null}
            </Card>
          ))}
        </div>
      )}
      <div className={`${CARD_GRID_CLASS} empty:hidden`}>
        <ProgressCards {...progress} today={toggle.today} onOpen={onOpen} />
      </div>
    </div>
  );
}

/** The next todo across every project. */
function NextBlock({
  projects,
  todos,
  onNewProject,
}: {
  projects: ProjectRow[];
  todos: TodoRow[];
  onNewProject: () => void;
}) {
  const byId = new Map(projects.map((project) => [project.id, project]));
  const open = openTodosByNext(todos.filter((row) => byId.has(row.data.projectId ?? "")));
  const next = open[0];
  const project = next ? byId.get(next.data.projectId!) : undefined;
  const left = open.filter((row) => row.data.projectId === project?.id).length;
  return (
    <Block labelledBy="next-heading">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-[min(100%,14rem)] flex-1">
          <h2
            id="next-heading"
            className="line-clamp-3 break-words text-xl font-semibold leading-tight tracking-tight"
          >
            {next ? `Next: ${next.data.title}` : "Nothing left to do"}
          </h2>
          <p className="mt-1 break-words text-sm text-[#c1d2da]">
            {project
              ? `${project.data.name}, ${countLabel(left, "todo")} left`
              : "Open a board to add its next todo."}
          </p>
        </div>
        <button type="button" onClick={onNewProject} className={BLUE_PRIMARY_BUTTON_CLASS}>
          <Plus aria-hidden="true" className="h-4 w-4" />
          New project
        </button>
      </div>
    </Block>
  );
}

function FirstProject({
  name,
  onNameChange,
  saving,
  error,
  onCreate,
  onMore,
}: {
  name: string;
  onNameChange: (name: string) => void;
  saving: boolean;
  error: string | null;
  onCreate: (name: string) => void;
  onMore: (name: string) => void;
}) {
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() && !saving) onCreate(name);
  };
  return (
    <Block labelledBy="first-project-heading">
      <h2 id="first-project-heading" className={BLOCK_STATEMENT_CLASS}>
        What are you working on?
      </h2>
      <p className="mt-2 text-sm text-[#c1d2da]">
        Name it now. Its board, todos and dates come after.
      </p>
      <form onSubmit={submit} className="mt-5 max-w-2xl space-y-2">
        <input
          aria-label="Project name"
          placeholder="Name your project"
          autoComplete="off"
          value={name}
          onChange={(event) => onNameChange(event.target.value)}
          className={`${BLOCK_FIELD_CLASS} h-11`}
        />
        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="submit"
            disabled={saving || !name.trim()}
            className={BLUE_PRIMARY_BUTTON_CLASS}
          >
            {saving ? "Creating..." : "Create project"}
          </button>
          <button type="button" onClick={() => onMore(name)} className={QUIET_BUTTON_CLASS}>
            Add details first
          </button>
        </div>
      </form>
      <InlineError>{error}</InlineError>
    </Block>
  );
}

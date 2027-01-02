import Link from "next/link";
import { Plus } from "lucide-react";

import OpenLink from "@/components/dashboard/OpenLink";
import Card from "@/components/ui/Card";
import MeterRow from "@/components/ui/MeterRow";
import { PROJECT_STARTERS } from "@/lib/projects/starters";
import type { ProjectRow, TodoRow } from "@/lib/todos/completion";
import { CARD_BUTTON_CLASS } from "@/lib/ui/heroStyles";

/** Progress of the three projects with the most open cards. */
export default function ProjectSummary({
  projects,
  todos,
}: {
  projects: ProjectRow[];
  todos: TodoRow[];
}) {
  const active = projects
    .filter(({ data }) => !data.archived)
    .map(({ id, data }) => {
      const cards = todos.filter((todo) => todo.data.projectId === id);
      const done = cards.filter((todo) => todo.data.done).length;
      return { id, name: data.name, total: cards.length, done };
    })
    .sort((a, b) => b.total - b.done - (a.total - a.done) || a.name.localeCompare(b.name));
  const total = active.reduce((sum, project) => sum + project.total, 0);
  const done = active.reduce((sum, project) => sum + project.done, 0);

  return (
    <Card id="projects" title="Projects" action={<OpenLink href="/projects" name="projects" />}>
      {active.length === 0 ? (
        <>
          <p className="text-sm text-neutral-400">
            Related todos on one board. Start from one that fits.
          </p>
          <ul aria-label="Project boards" className="mt-3 flex flex-wrap gap-2">
            {PROJECT_STARTERS.map(({ id, name }) => (
              <li key={id}>
                <Link
                  href={`/projects?start=${id}`}
                  aria-label={`Start a ${name} project`}
                  className={CARD_BUTTON_CLASS}
                >
                  <Plus aria-hidden="true" className="h-4 w-4" />
                  {name}
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <p className="text-sm tabular-nums text-neutral-400">
            {active.length} active
            {total > 0 ? `, ${done} of ${total} cards done` : ""}
          </p>
          <div className="mt-3 space-y-3">
            {active.slice(0, 3).map((project) => (
              <MeterRow
                key={project.id}
                label={project.name}
                value={
                  project.total === 0 ? "No cards yet" : `${project.done} of ${project.total}`
                }
                share={project.total === 0 ? 0 : project.done / project.total}
              />
            ))}
          </div>
        </>
      )}
    </Card>
  );
}

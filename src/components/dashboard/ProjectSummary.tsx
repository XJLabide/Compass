import OpenLink, { FirstStep } from "@/components/dashboard/OpenLink";
import Card from "@/components/ui/Card";
import MeterRow from "@/components/ui/MeterRow";
import type { ProjectRow, TodoRow } from "@/lib/todos/completion";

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
        <FirstStep href="/projects" action="Start a project">
          A project keeps related todos on one board.
        </FirstStep>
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

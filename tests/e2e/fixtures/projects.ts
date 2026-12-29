import { seedUserDocument } from "./auth";
import { daysAgo } from "./home";

/**
 * A dev project with three todos (one done) and a content project with one.
 * `name` is used for the dev project, one of its columns and a todo.
 */
export async function seedProjects(uid: string, name = "Portfolio site"): Promise<void> {
  const column = (id: string, columnName: string, order: number) => ({
    id,
    name: columnName,
    order,
  });
  await seedUserDocument(uid, "projects/site", {
    name,
    type: "dev",
    archived: false,
    description: `${name}, with case studies`,
    repositoryUrl: "https://github.com/example/portfolio",
    techStack: ["Next.js", "Tailwind", "Firebase"],
    columns: [column("backlog", "Backlog", 0), column("doing", name, 1), column("done", "Done", 2)],
  });
  await seedUserDocument(uid, "projects/video", {
    name: "Product video",
    type: "content",
    archived: false,
    topic: "Launch",
    contentPlatforms: ["youtube", "tiktok"],
    columns: [column("script", "Script", 0), column("publish", "Publish", 1)],
  });
  const todo = (id: string, fields: Record<string, string | number | boolean>) =>
    seedUserDocument(uid, `todos/${id}`, {
      done: false,
      projectId: "site",
      projectColumnId: "backlog",
      ...fields,
    });
  await Promise.all([
    todo("copy", {
      title: "Write the case study",
      dueDate: daysAgo(-1),
      priority: "high",
      note: `Start with ${name}`,
      projectOrder: 1000,
    }),
    todo("form", { title: `Add contact form to ${name}`, projectOrder: 2000 }),
    todo("home", {
      title: "Design the home page",
      done: true,
      projectColumnId: "done",
      projectOrder: 1000,
    }),
    todo("cut", {
      title: "Edit the first cut",
      projectId: "video",
      projectColumnId: "script",
      projectOrder: 1000,
    }),
  ]);
}

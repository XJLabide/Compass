import type { ProjectType } from "@/lib/db/types";

export interface ProjectStarter {
  id: "website" | "video" | "blog";
  name: string;
  type: ProjectType;
  /** First todos on its board, in order. */
  todos: readonly string[];
}

/** Boards to start from. Nothing here is stored until a project is created. */
export const PROJECT_STARTERS: readonly ProjectStarter[] = [
  {
    id: "website",
    name: "Website",
    type: "dev",
    todos: ["Plan the pages", "Design the home page", "Build and test", "Publish"],
  },
  {
    id: "video",
    name: "Video",
    type: "content",
    todos: ["Write the script", "Record", "Edit the first cut", "Publish"],
  },
  {
    id: "blog",
    name: "Blog post",
    type: "content",
    todos: ["Outline", "Draft", "Edit", "Publish"],
  },
];

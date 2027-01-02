import type { NewTodo } from "@/lib/todos/create";

export type TodoIdea = Pick<NewTodo, "title" | "recurrence"> & { note: string };

/** Todos to start a list with. Nothing here is stored until it is tapped. */
export const TODO_IDEAS: readonly TodoIdea[] = [
  { title: "Pay a bill", note: "One time" },
  { title: "Book a health check", note: "One time" },
  { title: "Back up your phone", note: "Weekly", recurrence: "weekly" },
  { title: "Renew an ID", note: "One time" },
];

/** Small enough to do on the day they are added. */
export const TODAY_TODO_IDEAS: readonly TodoIdea[] = [
  { title: "Pay a bill", note: "One time" },
  { title: "Reply to messages", note: "One time" },
  { title: "Book an appointment", note: "One time" },
];

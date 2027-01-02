"use client";

import { useState, type FormEvent } from "react";

import IdeaPicker from "@/components/starters/IdeaPicker";
import { InlineError } from "@/components/ui/Card";
import { FIELD_CLASS } from "@/components/ui/Field";
import type { LocalDate } from "@/lib/db/types";
import { createTodo } from "@/lib/todos/create";
import type { TodoIdea } from "@/lib/todos/ideas";
import { CARD_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import { useGuardedAction } from "@/lib/ui/useGuardedAction";
import { cn } from "@/lib/utils";

const TITLE_MAX_LENGTH = 500;

/** For a list with nothing on it: write the first todo, or tap one. */
export default function TodoStarter({
  uid,
  titles,
  ideas,
  dueDate,
}: {
  uid: string;
  /** Todos there already are. */
  titles: readonly string[];
  ideas: readonly TodoIdea[];
  /** When they are due. Without it they get no date. */
  dueDate?: LocalDate;
}) {
  const [title, setTitle] = useState("");
  const { busy, error, run } = useGuardedAction("Couldn't add that todo. Try again.");

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim()) return;
    void run("add", () => createTodo(uid, { title, dueDate })).then((saved) => {
      if (saved) setTitle("");
    });
  };

  return (
    <div>
      <form onSubmit={submit} className="mb-3 flex gap-2">
        <input
          type="text"
          value={title}
          maxLength={TITLE_MAX_LENGTH}
          onChange={(event) => setTitle(event.target.value)}
          aria-label={dueDate ? "New todo for today" : "New todo"}
          placeholder={dueDate ? "Add a todo for today" : "Add a todo"}
          autoComplete="off"
          enterKeyHint="done"
          className={cn(FIELD_CLASS, "h-11 min-w-0 flex-1")}
        />
        <button
          type="submit"
          aria-label="Add todo"
          disabled={busy.size > 0 || !title.trim()}
          className={CARD_BUTTON_CLASS}
        >
          Add
        </button>
      </form>
      <InlineError>{error}</InlineError>
      <IdeaPicker
        label="Todo ideas"
        layout="pills"
        ideas={ideas.map((idea) => ({ ...idea, name: idea.title }))}
        taken={titles}
        onAdd={(idea) => createTodo(uid, { ...idea, dueDate })}
      />
    </div>
  );
}

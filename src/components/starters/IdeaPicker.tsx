"use client";

import { useRef, useState } from "react";
import { Plus } from "lucide-react";

import { InlineError } from "@/components/ui/Card";
import { CARD_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import { useGuardedAction } from "@/lib/ui/useGuardedAction";

export interface Idea {
  name: string;
  /** "Every morning" */
  note: string;
}

const sameName = (a: string, b: string) =>
  a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

/** The ideas that are not on the list yet. */
export function ideasLeft<T extends Idea>(ideas: readonly T[], taken: readonly string[]): T[] {
  return ideas.filter(({ name }) => !taken.some((other) => sameName(other, name)));
}

/** Things to add with one tap. Each goes away once it is on the user's list. */
export default function IdeaPicker<T extends Idea>({
  label,
  ideas,
  taken,
  onAdd,
  layout,
}: {
  /** What the ideas are, for screen readers. */
  label: string;
  ideas: readonly T[];
  /** Names already on the list. */
  taken: readonly string[];
  onAdd: (idea: T) => Promise<unknown>;
  /** Pills fit in a small card. Rows also say how often. */
  layout: "pills" | "rows";
}) {
  const { busy, error, run } = useGuardedAction("Couldn't add that. Try again.");
  const [added, setAdded] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const left = ideasLeft(ideas, taken);

  // One at a time: the next idea moves under the finger when one goes away.
  const add = (idea: T) =>
    void run("add", () => onAdd(idea)).then((saved) => {
      if (!saved) return;
      setAdded(idea.name);
      // The button that had focus is gone, so keep the keyboard's place.
      if (document.activeElement === document.body) {
        listRef.current?.querySelector("button")?.focus({ preventScroll: true });
      }
    });

  const isBusy = busy.size > 0;
  const buttonProps = (idea: T) => ({
    type: "button" as const,
    "aria-label": `Add ${idea.name}`,
    "aria-disabled": isBusy || undefined,
    onClick: () => add(idea),
  });

  return (
    <>
      {left.length === 0 ? null : layout === "pills" ? (
        <ul ref={listRef} aria-label={label} className="flex flex-wrap gap-2">
          {left.map((idea) => (
            <li key={idea.name}>
              <button {...buttonProps(idea)} className={`${CARD_BUTTON_CLASS} text-left`}>
                <Plus aria-hidden="true" className="h-4 w-4 shrink-0" />
                {idea.name}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <ul ref={listRef} aria-label={label} className="divide-y divide-white/10">
          {left.map((idea) => (
            <li key={idea.name} className="flex min-h-14 items-center gap-3 py-2">
              <span className="min-w-0 flex-1 text-sm">
                <span className="block font-medium text-neutral-100">{idea.name}</span>
                <span className="block text-neutral-400">{idea.note}</span>
              </span>
              <button {...buttonProps(idea)} className={CARD_BUTTON_CLASS}>
                <Plus aria-hidden="true" className="h-4 w-4" />
                Add
              </button>
            </li>
          ))}
        </ul>
      )}
      <p role="status" className="sr-only">
        {added ? `${added} added` : null}
      </p>
      <InlineError>{error}</InlineError>
    </>
  );
}

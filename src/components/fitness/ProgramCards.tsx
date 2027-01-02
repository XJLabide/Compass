"use client";

import { useEffect, useRef, useState } from "react";

import { InlineError } from "@/components/ui/Card";
import { PROGRAM_TEMPLATES, type ProgramTemplate } from "@/lib/data/programTemplates";
import type { ProgramDoc } from "@/lib/db/types";
import { countLabel } from "@/lib/fitness/format";
import { CARD_BUTTON_CLASS, QUIET_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import { chooseFirstProgram, workoutGroups } from "@/lib/workout/chooseProgram";

export const PROGRAM_NOT_SAVED =
  "Couldn't save your program. Check your connection and try again.";
const DAYS_A_WEEK = 7;
/** Fewest days first. Each workout is done once a week. */
const PROGRAMS = [...PROGRAM_TEMPLATES].sort((a, b) => a.sessions.length - b.sessions.length);
const cardId = (id: string) => `program-${id}`;

/**
 * Saves the first program. The cards are gone once it is there, so focus moves
 * to the block at the top, which now holds that program.
 */
export function useChooseProgram(
  uid: string | null,
  program: ProgramDoc | null,
  /** Id of the block's heading. */
  headingId: string,
) {
  const [saving, setSaving] = useState(false);
  /** What could not be saved: a template's id, or "blank". */
  const [failed, setFailed] = useState<string | null>(null);
  const chosen = useRef(false);
  useEffect(() => {
    if (!program || !chosen.current) return;
    chosen.current = false;
    const heading = document.getElementById(headingId);
    heading?.focus({ preventScroll: true });
    // "end" goes all the way up, so the title row shows too.
    heading?.scrollIntoView({ block: "end" });
  }, [program, headingId]);

  const choose = async (template?: ProgramTemplate) => {
    if (!uid || saving) return;
    setSaving(true);
    setFailed(null);
    chosen.current = true;
    try {
      await chooseFirstProgram(uid, template);
    } catch {
      chosen.current = false;
      setFailed(template?.id ?? "blank");
    } finally {
      setSaving(false);
    }
  };
  return { choose, saving, failed };
}

/** In the block: goes to the program for that many days. */
export function DaysAWeek() {
  return (
    <nav aria-labelledby="days-a-week" className="mt-5">
      <p id="days-a-week" className="text-sm font-semibold">
        Days a week
      </p>
      <ul className="mt-2 grid max-w-sm grid-cols-4 gap-2">
        {PROGRAMS.map(({ id, sessions }) => (
          <li key={id}>
            <a href={`#${cardId(id)}`} className={`${QUIET_BUTTON_CLASS} w-full !px-0`}>
              {countLabel(sessions.length, "day")}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** The ready-made programs, shown until there is a program. */
export default function ProgramCards({
  saving,
  failed,
  onChoose,
}: {
  saving: boolean;
  failed: string | null;
  onChoose: (template: ProgramTemplate) => void;
}) {
  return (
    <section aria-labelledby="programs-heading" className="space-y-3 pt-3">
      <div>
        <h2 id="programs-heading" className="text-xl font-semibold tracking-tight text-white">
          Programs
        </h2>
        <p className="mt-1 text-sm text-neutral-400">You can change any of it afterwards.</p>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {PROGRAMS.map((template) => {
          const { id, name, description, sessions } = template;
          const rows = [
            ...workoutGroups(sessions),
            { name: countLabel(DAYS_A_WEEK - sessions.length, "rest day"), exercises: "" },
          ];
          return (
            <section
              key={id}
              id={cardId(id)}
              aria-labelledby={`${cardId(id)}-heading`}
              className="flex min-w-0 scroll-mt-4 flex-col rounded-2xl bg-[#18181a] p-4 target:ring-2 target:ring-accent sm:p-6"
            >
              <h3 id={`${cardId(id)}-heading`} className="text-base font-semibold text-white">
                {name}
              </h3>
              <p className="mt-1 text-sm text-neutral-400">{description}</p>
              <ul className="mb-4 mt-2 divide-y divide-white/10 text-sm">
                {rows.map(({ name: label, exercises }) => (
                  <li key={label} className="flex justify-between gap-3 py-2.5">
                    <span className="min-w-0 text-neutral-100">{label}</span>
                    <span className="shrink-0 tabular-nums text-neutral-400">{exercises}</span>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => onChoose(template)}
                disabled={saving}
                aria-label={`Use this program: ${name}`}
                className={`${CARD_BUTTON_CLASS} mt-auto self-start`}
              >
                Use this program
              </button>
              <InlineError>{failed === id ? PROGRAM_NOT_SAVED : null}</InlineError>
            </section>
          );
        })}
      </div>
    </section>
  );
}

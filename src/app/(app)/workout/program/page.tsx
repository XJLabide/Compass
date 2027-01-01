"use client";

import { useState } from "react";
import { serverTimestamp, updateDoc } from "firebase/firestore";
import { Pencil, Trash2 } from "lucide-react";
import clsx from "clsx";

import ProgramCards, {
  DaysAWeek,
  PROGRAM_NOT_SAVED,
  useChooseProgram,
} from "@/components/fitness/ProgramCards";
import NameDialog, { type NameRequest } from "@/components/program/NameDialog";
import BackLink from "@/components/ui/BackLink";
import Block, { BLOCK_STATEMENT_CLASS } from "@/components/ui/Block";
import Card, { CardSkeleton, InlineError } from "@/components/ui/Card";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import RowMenu from "@/components/ui/RowMenu";
import { repRange } from "@/components/workout/CurrentExercise";
import EditPlannedExercisesDialog from "@/components/workout/EditPlannedExercisesDialog";
import SwitchProgramDialog from "@/components/workout/SwitchProgramDialog";
import { useUserData } from "@/lib/data/UserDataProvider";
import { programPath } from "@/lib/db/paths";
import type { ProgramDoc, ProgramSession } from "@/lib/db/types";
import { countLabel } from "@/lib/fitness/format";
import {
  BLUE_PRIMARY_BUTTON_CLASS,
  CARD_BUTTON_CLASS,
  QUIET_BUTTON_CLASS,
} from "@/lib/ui/heroStyles";
import { useGuardedAction } from "@/lib/ui/useGuardedAction";

const PROGRAM_NAME_MAX_LENGTH = 120;
const WORKOUT_NAME_MAX_LENGTH = 64;

/**
 * `/workout/program`: the workouts in the active program.
 *
 * Every dialog saves its own change to the latest program, so there is nothing
 * left to save on the page itself.
 */
export default function ProgramPage() {
  const { uid, program, programLoaded } = useUserData();
  const [switching, setSwitching] = useState(false);
  const [naming, setNaming] = useState<NameRequest | null>(null);
  const [namingOpen, setNamingOpen] = useState(false);
  // Kept as it was when opened, so a change elsewhere cannot reset the editor.
  const [editing, setEditing] = useState<ProgramSession | null>(null);
  const [editFailed, setEditFailed] = useState(false);
  const [deleting, setDeleting] = useState<ProgramSession | null>(null);
  const firstProgram = useChooseProgram(uid, program, "program-heading");
  const { error, run } = useGuardedAction("Couldn't save your program. Try again.");

  const header = (
    <header className="flex min-h-11 items-center gap-3">
      <BackLink href="/workout" label="Back to Fitness" />
      <h1 className="text-[28px] font-semibold leading-tight tracking-tight text-white">Program</h1>
    </header>
  );

  if (!uid || !programLoaded) {
    return (
      <div className="space-y-3">
        {header}
        <div role="status">
          <span className="sr-only">Loading program</span>
          <CardSkeleton />
        </div>
      </div>
    );
  }

  const save = (change: Partial<Pick<ProgramDoc, "name" | "sessions">>) =>
    run("program", () =>
      updateDoc(programPath(uid), { ...change, updatedAt: serverTimestamp() }),
    );
  const sessions = program?.sessions ?? [];
  const saveSession = (id: string, change: Partial<ProgramSession>) =>
    save({
      sessions: sessions.map((session) => (session.id === id ? { ...session, ...change } : session)),
    });
  const askName = (request: NameRequest) => {
    setNaming(request);
    setNamingOpen(true);
  };
  const exerciseCount = sessions.reduce((sum, { exercises }) => sum + exercises.length, 0);

  return (
    <div className="space-y-3">
      {header}
      <Block labelledBy="program-heading">
        <h2
          id="program-heading"
          tabIndex={-1}
          className={`${BLOCK_STATEMENT_CLASS} line-clamp-3 break-words outline-none`}
        >
          {program ? program.name : "Choose a program to start from"}
        </h2>
        <p className="mt-1.5 text-[#c1d2da]">
          {!program
            ? "Pick a ready-made one below, or build your own."
            : sessions.length === 0
              ? "No workouts yet. Add the first one."
              : `${countLabel(sessions.length, "workout")}, ${countLabel(exerciseCount, "exercise")}`}
        </p>
        {program ? null : <DaysAWeek />}
        <div className="mt-5 flex flex-wrap gap-2">
          {program ? (
            <>
              <button
                type="button"
                onClick={() =>
                  askName({
                    title: "Add workout",
                    description: "Name it, then add its exercises.",
                    initial: `Workout ${sessions.length + 1}`,
                    maxLength: WORKOUT_NAME_MAX_LENGTH,
                    action: "Add workout",
                    onSave: async (name) => {
                      const added = { id: `session-${Date.now().toString(36)}`, name, exercises: [] };
                      return save({ sessions: [...sessions, added] });
                    },
                  })
                }
                className={BLUE_PRIMARY_BUTTON_CLASS}
              >
                Add workout
              </button>
              <button
                type="button"
                onClick={() =>
                  askName({
                    title: "Rename program",
                    description: "This changes its name only.",
                    initial: program.name,
                    maxLength: PROGRAM_NAME_MAX_LENGTH,
                    action: "Save",
                    onSave: (name) => save({ name }),
                  })
                }
                className={QUIET_BUTTON_CLASS}
              >
                Rename
              </button>
              <button
                type="button"
                onClick={() => setSwitching(true)}
                className={QUIET_BUTTON_CLASS}
              >
                Switch program
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => void firstProgram.choose()}
              disabled={firstProgram.saving}
              className={BLUE_PRIMARY_BUTTON_CLASS}
            >
              Build your own
            </button>
          )}
        </div>
        <InlineError>{firstProgram.failed === "blank" ? PROGRAM_NOT_SAVED : null}</InlineError>
      </Block>
      <InlineError>{namingOpen || editing ? null : error}</InlineError>
      {program ? null : (
        <ProgramCards
          saving={firstProgram.saving}
          failed={firstProgram.failed}
          onChoose={(template) => void firstProgram.choose(template)}
        />
      )}

      {/* As many columns as fill the row, so none is left empty. */}
      <div
        className={clsx(
          "grid items-start gap-3",
          sessions.length > 1 && "md:grid-cols-2",
          sessions.length > 2 && sessions.length !== 4 && "xl:grid-cols-3",
        )}
      >
        {sessions.map((session) => (
          <Card
            key={session.id}
            id={`workout-${session.id}`}
            title={session.name}
            action={
              <RowMenu
                name={session.name}
                actions={[
                  {
                    label: "Rename",
                    Icon: Pencil,
                    opensDialog: true,
                    onSelect: () =>
                      askName({
                        title: "Rename workout",
                        description: "Workouts you already did keep their old name.",
                        initial: session.name,
                        maxLength: WORKOUT_NAME_MAX_LENGTH,
                        action: "Save",
                        onSave: (name) => saveSession(session.id, { name }),
                      }),
                  },
                  {
                    label: "Delete",
                    Icon: Trash2,
                    danger: true,
                    opensDialog: true,
                    onSelect: () => setDeleting(session),
                  },
                ]}
              />
            }
          >
            {session.exercises.length > 0 ? (
              <ul className="divide-y divide-white/10">
                {session.exercises.map((exercise, index) => (
                  <li key={`${exercise.exerciseId}-${index}`} className="py-2.5">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="line-clamp-2 min-w-0 break-words text-neutral-100">
                        {exercise.name}
                      </span>
                      <span className="shrink-0 text-sm tabular-nums text-neutral-400">
                        {exercise.targetSets} × {repRange(exercise, "–")}
                      </span>
                    </div>
                    {exercise.notes ? (
                      <p className="mt-0.5 line-clamp-2 break-words text-sm text-neutral-400">
                        {exercise.notes}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-neutral-400">No exercises yet.</p>
            )}
            <button
              type="button"
              onClick={() => {
                setEditFailed(false);
                setEditing(session);
              }}
              aria-label={`${session.exercises.length > 0 ? "Edit" : "Add"} exercises in ${session.name}`}
              className={`${CARD_BUTTON_CLASS} mt-3 w-full`}
            >
              {session.exercises.length > 0 ? "Edit exercises" : "Add exercises"}
            </button>
          </Card>
        ))}
      </div>

      <NameDialog
        open={namingOpen}
        request={naming}
        error={error}
        onClose={() => setNamingOpen(false)}
      />
      <EditPlannedExercisesDialog
        open={editing !== null}
        title={editing?.name ?? ""}
        sessionName={editing?.name ?? ""}
        sessionId={editing?.id}
        initial={editing?.exercises ?? []}
        error={editFailed ? error : null}
        onSave={async (exercises) => {
          if (!editing) return;
          // Stays open if it fails, so the changes are not lost.
          const saved = await saveSession(editing.id, { exercises });
          setEditFailed(!saved);
          if (saved) setEditing(null);
        }}
        onCancel={() => setEditing(null)}
      />
      <ConfirmDialog
        open={deleting !== null}
        tone="danger"
        title={`Delete ${deleting?.name ?? "this workout"}?`}
        description="It leaves your program. Workouts you already did stay in your history."
        confirmLabel="Delete"
        onConfirm={() => {
          if (deleting) void save({ sessions: sessions.filter(({ id }) => id !== deleting.id) });
          setDeleting(null);
        }}
        onCancel={() => setDeleting(null)}
      />
      {program ? (
        <SwitchProgramDialog
          open={switching}
          uid={uid}
          currentName={program.name}
          onClose={() => setSwitching(false)}
        />
      ) : null}
    </div>
  );
}

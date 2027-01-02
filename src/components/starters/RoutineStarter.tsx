"use client";

import IdeaPicker from "@/components/starters/IdeaPicker";
import { createRoutine } from "@/lib/routines/create";
import { ROUTINE_IDEAS } from "@/lib/routines/ideas";

/** Routines to add with one tap, while there are none. */
export default function RoutineStarter({
  uid,
  names,
  layout = "pills",
}: {
  uid: string;
  /** Routines there already are. */
  names: readonly string[];
  layout?: "pills" | "rows";
}) {
  return (
    <IdeaPicker
      label="Routine ideas"
      layout={layout}
      ideas={ROUTINE_IDEAS}
      taken={names}
      onAdd={(idea) => createRoutine(uid, idea)}
    />
  );
}

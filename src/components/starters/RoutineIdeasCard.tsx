"use client";

import { useEffect, useState } from "react";
import { onSnapshot } from "firebase/firestore";

import { ideasLeft } from "@/components/starters/IdeaPicker";
import RoutineStarter from "@/components/starters/RoutineStarter";
import Card from "@/components/ui/Card";
import { routinesPath } from "@/lib/db/paths";
import { ROUTINE_IDEAS } from "@/lib/routines/ideas";
import { useOnceTrue } from "@/lib/ui/useOnceTrue";

/** Routines to start with, on the Todos tab. Left out for anyone who has some. */
export default function RoutineIdeasCard({ uid }: { uid: string }) {
  /** Null until loaded, and after a failure: then it is not known to be empty. */
  const [names, setNames] = useState<string[] | null>(null);
  useEffect(
    () =>
      onSnapshot(
        routinesPath(uid),
        (snap) => setNames(snap.docs.map((doc) => doc.data().name)),
        () => setNames(null),
      ),
    [uid],
  );
  const wasEmpty = useOnceTrue(names?.length === 0);
  if (!wasEmpty || names === null || ideasLeft(ROUTINE_IDEAS, names).length === 0) return null;
  return (
    <Card id="routine-ideas" title="Make it a routine">
      <p className="text-sm text-neutral-400">
        For things you do most days. They go on the Routines tab.
      </p>
      <RoutineStarter uid={uid} names={names} layout="rows" />
    </Card>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  type FieldValue,
} from "firebase/firestore";

import { useAuth } from "@/lib/auth/useAuth";
import { useActiveDay } from "@/lib/day/ActiveDayProvider";
import { exercisesPath, profilePath, programPath, sessionPath, sessionsPath } from "@/lib/db/paths";
import type {
  Exercise,
  LoggedSet,
  PlannedExercise,
  Profile,
  ProgramDoc,
  SessionDoc,
} from "@/lib/db/types";

import ExerciseCard from "@/components/workout/ExerciseCard";
import QuickAddExercise from "@/components/workout/QuickAddExercise";
import EditPlannedExercisesDialog, {
  type PlannedExerciseSwap,
} from "@/components/workout/EditPlannedExercisesDialog";
import SaveSwapPrompt from "@/components/workout/SaveSwapPrompt";
import {
  computeDurationMin,
  loadLastSessionPrefill,
  toMillis,
  type PrefillMap,
} from "@/lib/workout/prefill";
import { finishSession as runPRDetection } from "@/lib/workout/finishSession";
import { isPastEditWindow } from "@/lib/workout/recovery";
import { applyProgramPlan, programPlansEqual } from "@/lib/workout/applyProgramSwap";
import { getMasterExercise } from "@/lib/workout/exerciseSubs";
import { isPlaceholderSet } from "@/lib/workout/placeholderSet";
import {
  applySetOperations,
  deleteSetOnline,
  readSetOperations,
  SetConflictError,
  syncSetOperations,
  updateSetOnline,
  writeSetOperations,
  type SetOperation,
} from "@/lib/workout/offlineSets";
import { Calendar, Pencil } from "lucide-react";

/** Format a YYYY-MM-DD string for display, e.g. "May 22, 2026". */
function formatLocalDate(yyyyMmDd: string): string {
  // Parse as local midnight to avoid UTC-shift display issues.
  const [year, month, day] = yyyyMmDd.split("-").map(Number);
  return new Date(year, (month ?? 1) - 1, day ?? 1).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

/**
 * `/workout/[id]` — live session logger.
 *
 * Responsibilities now (fn-4-p9x.2 + .3):
 *   - Subscribe to the session, profile (unit system), and active program.
 *   - Render one `ExerciseCard` per planned exercise plus any unplanned
 *     exercises the user has quick-added (which surface via session.sets
 *     entries whose exerciseId doesn't match a planned slot).
 *   - Append-only writes to `sets[]` via immutable replacement.
 *   - Cross-session prefill (.3): on mount, fetch the most recent COMPLETED
 *     session of the same `programSessionId`, derive the heaviest set per
 *     exerciseId, and pass as a "ghost" hint to each card.
 *   - Quick-add unplanned exercise (.3): appends a placeholder zero-set to
 *     `sets[]` so the exercise surfaces as its own card.
 *   - Finish session (.3): write `status=completed`, `finishedAt`,
 *     `durationMin`, fire the (placeholder) PR detection hook, and route
 *     back to `/workout`.
 *
 * Out of scope:
 *   - PR detection logic (.4) — wired via `runPRDetectionPlaceholder`.
 *   - In-progress session recovery + 48h edit window (.5).
 *
 * Fallback when `programSessionId` is missing / legacy: we synthesize one
 * `PlannedExercise` per distinct exerciseId already present in `sets[]` so
 * the lifter keeps a usable surface.
 */
export default function WorkoutSessionPage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const sessionId = params?.id ?? searchParams.get("id") ?? undefined;
  const router = useRouter();
  const { user } = useAuth();
  const { actualDate } = useActiveDay();

  const [serverSession, setServerSession] = useState<SessionDoc | null>(null);
  const [pendingSets, setPendingSets] = useState<SetOperation[]>([]);
  const pendingSetsRef = useRef<SetOperation[]>([]);
  const [online, setOnline] = useState(true);
  const [retrySync, setRetrySync] = useState(0);
  const [syncingSets, setSyncingSets] = useState(false);
  const [setConflict, setSetConflict] = useState(false);
  const [setSyncError, setSetSyncError] = useState("");
  const syncingSetsRef = useRef(false);
  const session = useMemo(
    () => serverSession ? { ...serverSession, sets: applySetOperations(serverSession.sets ?? [], pendingSets) } : null,
    [serverSession, pendingSets],
  );
  const [program, setProgram] = useState<ProgramDoc | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);

  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [lastSessionPrefill, setLastSessionPrefill] = useState<PrefillMap>(
    () => new Map(),
  );

  /** User's own exercise collection — keyed by exerciseId. Provides gifUrl /
   * instructions for exercises imported from ExerciseDB or created custom. */
  const [userExercises, setUserExercises] = useState<Map<string, Exercise>>(
    () => new Map(),
  );

  const [finishing, setFinishing] = useState(false);
  const [finishError, setFinishError] = useState<string | null>(null);

  const [dateFixing, setDateFixing] = useState(false);
  const [dateFixError, setDateFixError] = useState("");
  const fixDateToToday = useCallback(async () => {
    if (!user?.uid || !sessionId || !session || isPastEditWindow(session)) return;
    setDateFixing(true);
    setDateFixError("");
    try {
      await updateDoc(sessionPath(user.uid, sessionId), {
        originalLocalDate: session.originalLocalDate ?? session.localDate,
        localDate: actualDate,
        updatedAt: serverTimestamp(),
      });
    } catch (cause) {
      setDateFixError(cause instanceof Error ? cause.message : "Could not correct this session date.");
    } finally {
      setDateFixing(false);
    }
  }, [user?.uid, sessionId, session, actualDate]);

  // Mid-session edit state.
  const [editOpen, setEditOpen] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [programSaveDraft, setProgramSaveDraft] = useState<{ sessionId: string; sessionName: string; exercises: PlannedExercise[] } | null>(null);
  const [programSaveError, setProgramSaveError] = useState("");
  const [savingSwap, setSavingSwap] = useState(false);

  // ---------------------------------------------------------------------------
  // Realtime subscriptions
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (!user?.uid || !sessionId) return;
    const unsub = onSnapshot(
      sessionPath(user.uid, sessionId),
      (snap) => {
        setServerSession(snap.data() ?? null);
        setLoaded(true);
      },
      (err) => {
        setError(err.message);
        setLoaded(true);
      },
    );
    return () => unsub();
  }, [user?.uid, sessionId]);

  useEffect(() => {
    if (!user?.uid || !sessionId) return;
    const stored = readSetOperations(user.uid, sessionId);
    pendingSetsRef.current = stored;
    setPendingSets(stored);
    setOnline(navigator.onLine);
    const connected = () => { setOnline(true); setRetrySync((value) => value + 1); };
    const disconnected = () => setOnline(false);
    window.addEventListener("online", connected);
    window.addEventListener("offline", disconnected);
    return () => {
      window.removeEventListener("online", connected);
      window.removeEventListener("offline", disconnected);
    };
  }, [user?.uid, sessionId]);

  const queueSetOperations = useCallback((operations: SetOperation[]) => {
    if (!user?.uid || !sessionId) throw new Error("Session not ready.");
    const next = [...pendingSetsRef.current, ...operations];
    writeSetOperations(user.uid, sessionId, next);
    pendingSetsRef.current = next;
    setPendingSets(next);
    setSetSyncError("");
  }, [user?.uid, sessionId]);

  useEffect(() => {
    if (!user?.uid || !sessionId || !online || setConflict || pendingSets.length === 0 || syncingSetsRef.current) return;
    const batch = pendingSets;
    syncingSetsRef.current = true;
    setSyncingSets(true);
    syncSetOperations(user.uid, sessionId, batch)
      .then(() => {
        setServerSession((current) => current ? {
          ...current,
          sets: applySetOperations(current.sets ?? [], batch),
        } : current);
        const done = new Set(batch.map((operation) => operation.id));
        setPendingSets((current) => {
          const next = current.filter((operation) => !done.has(operation.id));
          writeSetOperations(user.uid, sessionId, next);
          pendingSetsRef.current = next;
          return next;
        });
        setSetSyncError("");
      })
      .catch((cause) => {
        if (cause instanceof SetConflictError) setSetConflict(true);
        else setSetSyncError(cause instanceof Error ? cause.message : "Could not sync sets.");
      })
      .finally(() => {
        syncingSetsRef.current = false;
        setSyncingSets(false);
      });
  }, [user?.uid, sessionId, online, setConflict, pendingSets, retrySync]);

  const recoverPendingSets = useCallback(async () => {
    if (!user?.uid || !sessionId || !session || pendingSets.length === 0) return;
    setSyncingSets(true);
    try {
      const ref = doc(sessionsPath(user.uid));
      await setDoc(ref, {
        localDate: session.localDate,
        originalLocalDate: session.originalLocalDate ?? session.localDate,
        name: `Recovered ${session.name}`,
        activityType: "weight_lifting",
        source: "compass",
        programSessionId: session.programSessionId,
        status: "in_progress",
        sets: applySetOperations([], pendingSets).map((set, index) => ({ ...set, order: index })),
        plannedExercises: session.plannedExercises ?? [],
        date: serverTimestamp(),
        startedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      writeSetOperations(user.uid, sessionId, []);
      pendingSetsRef.current = [];
      setPendingSets([]);
      router.replace(`/workout/${ref.id}`);
      setSetConflict(false);
      setSetSyncError("");
    } catch (cause) {
      setSetSyncError(cause instanceof Error ? cause.message : "Could not sync sets.");
    } finally {
      setSyncingSets(false);
    }
  }, [user?.uid, sessionId, session, pendingSets, router]);

  useEffect(() => {
    if (!user?.uid) return;
    const unsub = onSnapshot(
      programPath(user.uid),
      (snap) => setProgram(snap.data() ?? null),
      (err) => setError(err.message),
    );
    return () => unsub();
  }, [user?.uid]);

  useEffect(() => {
    if (!user?.uid) return;
    const unsub = onSnapshot(
      profilePath(user.uid),
      (snap) => setProfile(snap.data() ?? null),
      (err) => setError(err.message),
    );
    return () => unsub();
  }, [user?.uid]);

  // Subscribe to the user's own exercise library so gifUrl / instructions are
  // available for ExerciseDB-imported and custom exercises (not just master).
  useEffect(() => {
    if (!user?.uid) return;
    const unsub = onSnapshot(
      exercisesPath(user.uid),
      (snap) => {
        const map = new Map<string, Exercise>();
        snap.forEach((doc) => map.set(doc.id, doc.data()));
        setUserExercises(map);
      },
      (err) => {
        // Non-fatal: master data still used as fallback.
        // eslint-disable-next-line no-console
        console.warn("User exercises subscription error:", err);
      },
    );
    return () => unsub();
  }, [user?.uid]);

  // ---------------------------------------------------------------------------
  // Cross-session prefill: fetch the most-recent completed session of the
  // same program slot once we know the session's slot id. One-shot fetch on
  // mount (not subscribed) — historical data doesn't change during a workout.
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (!user?.uid || !sessionId) return;
    const slotId = session?.programSessionId;
    if (!slotId) {
      setLastSessionPrefill(new Map());
      return;
    }
    let cancelled = false;
    loadLastSessionPrefill(user.uid, slotId, sessionId)
      .then((map) => {
        if (!cancelled) setLastSessionPrefill(map);
      })
      .catch((err) => {
        // Non-fatal: prefill is a hint, not load-bearing.
        if (!cancelled) {
          // eslint-disable-next-line no-console
          console.warn("Last-session prefill load failed:", err);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [user?.uid, sessionId, session?.programSessionId]);

  // ---------------------------------------------------------------------------
  // Plan resolution: planned exercises this session is meant to follow,
  // plus any quick-added unplanned exercises.
  // ---------------------------------------------------------------------------
  const plannedExercises: PlannedExercise[] = useMemo(() => {
    if (!session) return [];

    const planned: PlannedExercise[] = [];
    const seen = new Set<string>();

    // Prefer the per-session override when present (the user edited this
    // session's plan). Otherwise fall back to the program template.
    if (Array.isArray(session.plannedExercises)) {
      const inOrder = [...session.plannedExercises].sort(
        (a, b) => a.order - b.order,
      );
      inOrder.forEach((p) => {
        planned.push(p);
        seen.add(p.exerciseId);
      });
    } else if (session.programSessionId && program) {
      const slot = program.sessions.find(
        (s) => s.id === session.programSessionId,
      );
      if (slot) {
        const inOrder = [...slot.exercises].sort((a, b) => a.order - b.order);
        inOrder.forEach((p) => {
          planned.push(p);
          seen.add(p.exerciseId);
        });
      }
    }

    // Append any exerciseId in `sets[]` that's NOT in the planned list —
    // these are quick-added (unplanned / freeform) exercises OR previously
    // logged exercises whose planned entry was removed mid-session. They
    // render as a no-target card so the user can keep viewing/logging.
    const sets = session.sets ?? [];
    let nextOrder = planned.length;
    sets.forEach((s) => {
      if (seen.has(s.exerciseId)) return;
      seen.add(s.exerciseId);
      planned.push({
        exerciseId: s.exerciseId,
        name: getMasterExercise(s.exerciseId)?.name ?? s.exerciseId,
        targetSets: 0,
        repRangeLow: 0,
        repRangeHigh: 0,
        order: nextOrder++,
      });
    });

    return planned;
  }, [session, program]);

  // Group logged sets by exercise for cheap lookup in the render loop.
  // We also strip out any "placeholder" set we wrote on quick-add to anchor
  // the exercise into the session: a set marked `placeholder: true` (or, for
  // legacy docs, a 0×0 set with no `placeholder` field) is not a real logged
  // set, just a marker. See `isPlaceholderSet` for the full rule.
  const setsByExercise = useMemo(() => {
    const map = new Map<string, LoggedSet[]>();
    (session?.sets ?? []).forEach((set) => {
      if (isPlaceholderSet(set)) return;
      const arr = map.get(set.exerciseId) ?? [];
      arr.push(set);
      map.set(set.exerciseId, arr);
    });
    return map;
  }, [session?.sets]);

  // ---------------------------------------------------------------------------
  // Exercise definition lookup: user collection wins over master data so
  // ExerciseDB-imported and custom exercises surface their gifUrl/instructions.
  // ---------------------------------------------------------------------------
  const getExerciseDef = useCallback(
    (
      exerciseId: string,
    ): Pick<Exercise, "name" | "gifUrl" | "instructions"> | null => {
      const userEx = userExercises.get(exerciseId);
      if (userEx) return userEx;
      const masterEx = getMasterExercise(exerciseId);
      return masterEx ?? null;
    },
    [userExercises],
  );

  // ---------------------------------------------------------------------------
  // Persistence: append a single new set via immutable replacement of sets[].
  // ---------------------------------------------------------------------------
  const handleLogSet = useCallback(
    async (input: {
      exerciseId: string;
      weightKg: number;
      reps: number;
      rpe?: number;
      setCount: number;
    }) => {
      if (!user?.uid || !sessionId || !session) {
        throw new Error("Session not ready.");
      }
      // Defensive clamp — the SetRow stepper already enforces [1, 10] but
      // we don't trust the call site to have done that.
      const count = Math.max(1, Math.min(10, Math.floor(input.setCount)));
      const existing = session.sets ?? [];
      const baseOrder =
        existing.reduce((max, s) => Math.max(max, s.order), -1) + 1;
      // Build N identical sets with sequential order numbers
      // (baseOrder + 0, baseOrder + 1, ..., baseOrder + count - 1) and append
      // all of them in a single immutable replacement so the write is atomic
      // and onSnapshot fires once with the final state.
      const newSets: LoggedSet[] = Array.from({ length: count }, (_, i) => ({
        clientId: crypto.randomUUID(),
        exerciseId: input.exerciseId,
        weightKg: input.weightKg,
        reps: input.reps,
        order: baseOrder + i,
        ...(typeof input.rpe === "number" ? { rpe: input.rpe } : {}),
      }));
      queueSetOperations(newSets.map((set) => ({ id: set.clientId!, kind: "add", set })));
    },
    [user?.uid, sessionId, session, queueSetOperations],
  );

  // ---------------------------------------------------------------------------
  // Edit an already-logged set: find by order, apply updates, write atomically.
  // ---------------------------------------------------------------------------
  const handleEditSet = useCallback(
    async (
      setOrder: number,
      updates: { weightKg: number; reps: number; rpe?: number },
    ) => {
      if (!user?.uid || !sessionId || !session) {
        throw new Error("Session not ready.");
      }
      const existing = session.sets ?? [];
      const before = existing.find((set) => set.order === setOrder);
      if (!before) throw new Error("Set not found.");
      if (!navigator.onLine) throw new Error("Connect to the internet to edit a set. New set logging still works offline.");
      if (pendingSets.some((operation) => operation.set.clientId === before.clientId)) throw new Error("This set is waiting to sync. You can edit it after sync finishes.");
      const { rpe: _previousRpe, ...withoutRpe } = before;
      const set: LoggedSet = {
        ...withoutRpe,
        weightKg: updates.weightKg,
        reps: updates.reps,
        ...(typeof updates.rpe === "number" ? { rpe: updates.rpe } : {}),
      };
      await updateSetOnline(user.uid, sessionId, before, set);
    },
    [user?.uid, sessionId, session, pendingSets],
  );

  // ---------------------------------------------------------------------------
  // Delete an already-logged set: filter out by order, write atomically.
  // ---------------------------------------------------------------------------
  const handleDeleteSet = useCallback(
    async (setOrder: number) => {
      if (!user?.uid || !sessionId || !session) {
        throw new Error("Session not ready.");
      }
      if (!navigator.onLine) throw new Error("Connect to the internet to remove a set. New set logging still works offline.");
      const existing = session.sets ?? [];
      const before = existing.find((set) => set.order === setOrder);
      if (!before) throw new Error("Set not found.");
      await deleteSetOnline(user.uid, sessionId, before);
    },
    [user?.uid, sessionId, session],
  );

  // ---------------------------------------------------------------------------
  // Quick-add unplanned exercise: append a "placeholder" zero set so the
  // exercise surfaces as its own card immediately. The placeholder is hidden
  // from the per-exercise logged list (see `setsByExercise` above) and is
  // pruned again at finish time before computing duration / PRs.
  // ---------------------------------------------------------------------------
  const handleQuickAdd = useCallback(
    async (input: { exerciseId: string; exercise: Exercise }) => {
      if (!user?.uid || !sessionId || !session) return;
      const existing = session.sets ?? [];
      // If the exercise is already represented (planned in the per-session
      // override, planned in the program template, or previously logged in
      // sets), don't append a second placeholder.
      const inOverride =
        session.plannedExercises?.some(
          (p) => p.exerciseId === input.exerciseId,
        ) ?? false;
      const inProgram =
        !session.plannedExercises &&
        (program?.sessions
          .find((s) => s.id === session.programSessionId)
          ?.exercises.some((e) => e.exerciseId === input.exerciseId) ??
          false);
      const alreadyPresent =
        existing.some((s) => s.exerciseId === input.exerciseId) ||
        inOverride ||
        inProgram;
      if (alreadyPresent) return;

      const nextOrder =
        existing.reduce((max, s) => Math.max(max, s.order), -1) + 1;
      const anchor: LoggedSet = {
        clientId: crypto.randomUUID(),
        exerciseId: input.exerciseId,
        weightKg: 0,
        reps: 0,
        order: nextOrder,
        placeholder: true,
      };
      queueSetOperations([{ id: anchor.clientId!, kind: "add", set: anchor }]);
    },
    [user?.uid, sessionId, session, program, queueSetOperations],
  );

  // ---------------------------------------------------------------------------
  // Finish session: flip status, write finishedAt + durationMin, prune the
  // placeholder anchors for any quick-added exercises that never got a real
  // set logged against them, then run PR detection (placeholder for now).
  // Routes back to /workout on success.
  // ---------------------------------------------------------------------------
  const handleFinish = useCallback(async () => {
    if (!user?.uid || !sessionId || !session) return;
    if (finishing) return;
    if (pendingSets.length > 0) {
      setFinishError("Sync your pending sets before finishing this session.");
      return;
    }
    setFinishing(true);
    setFinishError(null);
    try {
      const startedMs = toMillis(session.startedAt) ?? Date.now();
      const finishedMs = Date.now();
      const durationMin = computeDurationMin(startedMs, finishedMs);

      // Prune placeholder anchors so they don't pollute history.
      const cleanedSets = (session.sets ?? []).filter(
        (s) => !isPlaceholderSet(s),
      );

      const patch: {
        status: "completed";
        finishedAt: FieldValue;
        durationMin: number;
        sets: LoggedSet[];
        updatedAt: FieldValue;
      } = {
        status: "completed",
        finishedAt: serverTimestamp(),
        durationMin,
        sets: cleanedSets,
        updatedAt: serverTimestamp(),
      };
      await updateDoc(sessionPath(user.uid, sessionId), patch);

      // PR detection (fn-4-p9x.4). Best-effort: if it throws we surface a
      // non-fatal warning rather than blocking the route — the session is
      // already persisted as `completed` above.
      try {
        await runPRDetection(user.uid, sessionId);
      } catch (prErr) {
        // eslint-disable-next-line no-console
        console.warn("PR detection failed:", prErr);
      }

      router.push("/workout");
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to finish session.";
      setFinishError(message);
      setFinishing(false);
    }
  }, [user?.uid, sessionId, session, finishing, router, pendingSets.length]);

  // ---------------------------------------------------------------------------
  // Mid-session edit handlers.
  // ---------------------------------------------------------------------------
  const loggedExerciseIds = useMemo(() => {
    const s = new Set<string>();
    (session?.sets ?? []).forEach((set) => {
      if (isPlaceholderSet(set)) return;
      s.add(set.exerciseId);
    });
    return s;
  }, [session?.sets]);

  const handleEditSave = useCallback(
    async (next: PlannedExercise[], _swaps: PlannedExerciseSwap[]) => {
      if (!user?.uid || !sessionId) return;
      setEditError(null);
      try {
        const patch: { plannedExercises: PlannedExercise[]; updatedAt: FieldValue } =
          {
            plannedExercises: next,
            updatedAt: serverTimestamp(),
          };
        await updateDoc(sessionPath(user.uid, sessionId), patch);
        setEditOpen(false);
        setProgramSaveError("");
        const original = session?.programSessionId
          ? program?.sessions.find((item) => item.id === session.programSessionId)
          : null;
        if (original && !programPlansEqual(next, original.exercises)) {
          setProgramSaveDraft({ sessionId: original.id, sessionName: original.name, exercises: next });
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Failed to save edits.";
        setEditError(message);
      }
    },
    [user?.uid, sessionId, session, program],
  );

  const handleSwapYes = useCallback(async () => {
    if (!user?.uid || !program || !programSaveDraft) return;
    setSavingSwap(true);
    try {
      await applyProgramPlan({
        uid: user.uid,
        program,
        sessionId: programSaveDraft.sessionId,
        exercises: programSaveDraft.exercises,
      });
      setProgramSaveDraft(null);
      setProgramSaveError("");
    } catch (err) {
      setProgramSaveError(err instanceof Error ? err.message : "Could not save this plan to your program.");
    } finally {
      setSavingSwap(false);
    }
  }, [user?.uid, program, programSaveDraft]);

  const handleSwapNo = useCallback(() => {
    setProgramSaveDraft(null);
    setProgramSaveError("");
  }, []);

  // Initial planned list for the dialog: prefer override, else program template.
  const editInitial: PlannedExercise[] = useMemo(() => {
    if (Array.isArray(session?.plannedExercises)) {
      return [...session.plannedExercises].sort((a, b) => a.order - b.order);
    }
    if (session?.programSessionId && program) {
      const slot = program.sessions.find(
        (s) => s.id === session.programSessionId,
      );
      if (slot) return [...slot.exercises].sort((a, b) => a.order - b.order);
    }
    return [];
  }, [session?.plannedExercises, session?.programSessionId, program]);

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------
  const unitSystem = profile?.unitSystem ?? "metric";
  const inProgress = session?.status === "in_progress";
  // 48h edit window: once a session has been completed for >48h, the UI
  // becomes read-only. Edit affordances (quick-add, set logging) are gated
  // by `inProgress` so they're already hidden for completed sessions; this
  // flag surfaces an explicit banner and disables anything that might
  // otherwise allow late edits (e.g. rules-level guard mirrors this).
  const isLocked = session ? isPastEditWindow(session) : false;
  const totalSets = (session?.sets ?? []).filter(
    (s) => !isPlaceholderSet(s),
  ).length;

  return (
    <section className="pb-24 lg:pb-8">
      <Link
        href="/workout"
        className="text-xs font-medium text-muted hover:text-neutral-200"
      >
        ← Workout
      </Link>

      <div className="mt-2 flex items-baseline justify-between gap-3">
        <h1 className="text-2xl font-semibold text-neutral-100">
          {session?.name ?? "Session"}
        </h1>
        <div className="flex items-center gap-2">
          {inProgress && !isLocked ? (
            <button
              type="button"
              onClick={() => setEditOpen(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-neutral-900 px-2.5 text-[11px] font-medium text-neutral-100 transition hover:bg-neutral-800"
              aria-label="Edit session"
            >
              <Pencil aria-hidden="true" className="h-3 w-3 text-accent" />
              Edit
            </button>
          ) : null}
          {inProgress ? (
            <span className="inline-flex items-center rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-amber-300">
              In progress
            </span>
          ) : null}
        </div>
      </div>
      <p className="mt-1 flex items-center gap-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1">
          <Calendar aria-hidden="true" className="h-3 w-3 shrink-0" />
          {session?.localDate ? formatLocalDate(session.localDate) : "—"}
        </span>
        <span aria-hidden="true"> · </span>
        {totalSets} {totalSets === 1 ? "set" : "sets"} logged
      </p>
      {session?.source === "apple_health" ? <p className="mt-1 text-xs text-muted">Imported from Apple Watch</p> : null}
      {session?.linkedHealthKitWorkoutUUID ? <p className="mt-1 text-xs text-muted">Apple Watch record: <Link className="text-orange-300 hover:underline" href={"/fitness/activity/health-" + session.linkedHealthKitWorkoutUUID}>Open imported record</Link></p> : null}
      {session?.healthKitStatus === "deleted" ? <p role="status" className="mt-2 rounded-md border border-border bg-panel px-3 py-2 text-sm text-muted">Removed from Apple Health. This Compass record and its set history are preserved.</p> : null}
      {session?.originalLocalDate && session.originalLocalDate !== session.localDate ? (
        <p className="mt-1 text-xs text-muted">Originally planned for {formatLocalDate(session.originalLocalDate)}</p>
      ) : null}
      {session?.status === "completed" && session.localDate !== actualDate && !isLocked ? (
        <button type="button" onClick={() => void fixDateToToday()} disabled={dateFixing} className="mt-2 min-h-11 text-xs font-medium text-accent hover:underline disabled:opacity-50">
          {dateFixing ? "Updating date…" : `Fix date to ${formatLocalDate(actualDate)}`}
        </button>
      ) : null}
      {dateFixError ? <p role="alert" className="mt-1 text-xs text-red-300">{dateFixError}</p> : null}

      {error ? (
        <div
          role="alert"
          aria-live="polite"
          className="mt-4 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300"
        >
          {error}
        </div>
      ) : null}

      {editError ? (
        <div
          role="alert"
          aria-live="polite"
          className="mt-4 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300"
        >
          {editError}
        </div>
      ) : null}

      {pendingSets.length > 0 ? (
        <div role="status" aria-live="polite" className="mt-4 rounded-lg border border-border bg-panel p-3 text-sm">
          <p className="font-medium">
            {setConflict ? "This workout finished elsewhere; your sets are still saved on this iPhone" : syncingSets ? "Syncing sets…" : online ? "Sets saved on this iPhone; waiting to sync" : "Offline — sets saved on this iPhone"}
          </p>
          <p className="mt-1 text-xs text-muted">{pendingSets.length} new {pendingSets.length === 1 ? "set" : "sets"} waiting to sync</p>
          {setSyncError ? <p className="mt-2 text-xs text-red-300">{setSyncError}</p> : null}
          {setConflict ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => void recoverPendingSets()} disabled={syncingSets} className="min-h-11 rounded-md bg-accent px-3 text-xs font-semibold text-neutral-950 disabled:opacity-50">Save pending sets as a new workout</button>
            </div>
          ) : online && !syncingSets ? (
            <button type="button" onClick={() => setRetrySync((value) => value + 1)} className="mt-2 min-h-11 text-xs font-medium text-accent">Retry sync</button>
          ) : null}
        </div>
      ) : null}

      {isLocked ? (
        <div
          role="status"
          aria-live="polite"
          className="mt-4 rounded-lg border border-neutral-700 bg-neutral-900/60 px-3 py-2 text-sm text-neutral-300"
        >
          Read-only — this session finished more than 48 hours ago and can no
          longer be edited.
        </div>
      ) : null}

      {!loaded ? (
        <p className="mt-6 text-sm text-muted">Loading…</p>
      ) : !session ? (
        <p className="mt-6 text-sm text-muted">Session not found.</p>
      ) : (
        /* On lg+: 2-column layout — exercise list left, active detail right.
           Mobile: single column (default, no change). */
        <div className="mt-6 lg:grid lg:grid-cols-[1fr_360px] lg:gap-6 lg:items-start">
          {/* Left column: exercise cards */}
          <div>
            {plannedExercises.length === 0 ? (
              <p className="text-sm text-muted">
                No exercises planned for this session yet. Add one below.
              </p>
            ) : (
              <div className="space-y-4">
                {plannedExercises.map((planned) => {
                  const exDef = getExerciseDef(planned.exerciseId);
                  return (
                    <ExerciseCard
                      key={planned.exerciseId}
                      planned={planned}
                      loggedSetsForExercise={
                        setsByExercise.get(planned.exerciseId) ?? []
                      }
                      unitSystem={unitSystem}
                      lastSessionGhost={lastSessionPrefill.get(planned.exerciseId)}
                      onLogSet={handleLogSet}
                      onEditSet={handleEditSet}
                      onDeleteSet={handleDeleteSet}
                      gifUrl={exDef?.gifUrl}
                      instructions={exDef?.instructions}
                    />
                  );
                })}
              </div>
            )}

            {user?.uid && inProgress ? (
              <QuickAddExercise
                uid={user.uid}
                onSelect={handleQuickAdd}
                disabled={finishing}
              />
            ) : null}
          </div>

          {/* Right column (lg+): session controls panel.
              On mobile this renders below the exercise list in normal flow. */}
          {inProgress ? (
            <div className="mt-6 lg:mt-0 lg:sticky lg:top-20">
              <div className="rounded-xl border border-border bg-neutral-900/40 p-4 space-y-3">
                <h2 className="text-xs font-medium uppercase tracking-wide text-muted">
                  Session controls
                </h2>
                <button
                  type="button"
                  onClick={handleFinish}
                  disabled={finishing}
                  className="inline-flex h-11 w-full items-center justify-center rounded-lg bg-accent2 px-4 text-sm font-semibold text-neutral-900 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {finishing ? "Finishing…" : "Finish session"}
                </button>
                {finishError ? (
                  <div
                    role="alert"
                    aria-live="polite"
                    className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300"
                  >
                    {finishError}
                  </div>
                ) : null}
                <div className="border-t border-border pt-3">
                  <p className="text-xs text-muted">
                    {totalSets} {totalSets === 1 ? "set" : "sets"} logged
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    {session.localDate}
                  </p>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* Mid-session edit dialog */}
      <EditPlannedExercisesDialog
        open={editOpen}
        title="Edit this session"
        sessionName={session?.name ?? "Session"}
        sessionId={session?.programSessionId}
        initial={editInitial}
        loggedExerciseIds={loggedExerciseIds}
        onSave={handleEditSave}
        onCancel={() => setEditOpen(false)}
      />

      {/* Save-swap-to-program prompt */}
      <SaveSwapPrompt
        open={!!programSaveDraft}
        planChanges
        fromName=""
        toName=""
        sessionName={programSaveDraft?.sessionName ?? ""}
        error={programSaveError}
        busy={savingSwap}
        onYes={handleSwapYes}
        onNo={handleSwapNo}
      />
    </section>
  );
}

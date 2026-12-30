"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { CalendarCheck, ChevronLeft, Flag, Pencil, Plus } from "lucide-react";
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

import Card, { CARD_LINK_CLASS, CardSkeleton, InlineError } from "@/components/ui/Card";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import RowMenu, { type RowAction } from "@/components/ui/RowMenu";
import CurrentExercise, { repRange } from "@/components/workout/CurrentExercise";
import EditSetDialog, { type EditableSet } from "@/components/workout/EditSetDialog";
import ExerciseList from "@/components/workout/ExerciseList";
import ExerciseSwapPicker, { buildPickerPool } from "@/components/workout/ExerciseSwapPicker";
import FinishedWorkout from "@/components/workout/FinishedWorkout";
import { Dock, DoneActions, LogForm } from "@/components/workout/LogDock";
import SetList from "@/components/workout/SetList";
import WaitingSetsNotice from "@/components/workout/WaitingSetsNotice";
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
import { countLabel } from "@/lib/fitness/format";
import { longDate } from "@/lib/today/dates";
import { SOLID_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import { useHideTabBar } from "@/lib/ui/tabBarVisibility";

/** How long new sets may take to sync before the screen mentions it. */
const SLOW_SYNC_MS = 3_000;

/**
 * `/workout/[id]`: a workout while it is being done, and once it is finished.
 *
 * - One exercise at a time. Weight, reps and the log button stay fixed at the
 *   bottom on phones, in place of the tab bar.
 * - New sets go into a queue on the device first and sync from there, so they
 *   can be logged offline. Changing or deleting a saved set needs a connection
 *   (ADR 0009).
 * - Exercises come from this workout's own plan, or its program slot. Anything
 *   else that has sets is listed after them, without a target.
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
  // Sets the server has confirmed, kept until the workout we receive has them.
  // Without this a set could vanish for a moment between the two.
  const [confirmedSets, setConfirmedSets] = useState<SetOperation[]>([]);
  const [online, setOnline] = useState(true);
  const [retrySync, setRetrySync] = useState(0);
  const [syncingSets, setSyncingSets] = useState(false);
  const [setConflict, setSetConflict] = useState(false);
  const [setSyncError, setSetSyncError] = useState("");
  const syncingSetsRef = useRef(false);
  const session = useMemo(
    () => serverSession ? { ...serverSession, sets: applySetOperations(serverSession.sets ?? [], [...confirmedSets, ...pendingSets]) } : null,
    [serverSession, confirmedSets, pendingSets],
  );
  useEffect(() => {
    const received = new Set((serverSession?.sets ?? []).map((set) => set.clientId));
    setConfirmedSets((current) => {
      const missing = current.filter((operation) => !received.has(operation.id));
      return missing.length === current.length ? current : missing;
    });
  }, [serverSession, confirmedSets]);
  const [program, setProgram] = useState<ProgramDoc | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);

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
        setConfirmedSets((current) => [...current, ...batch]);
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
      (snap) => {
        setProfile(snap.data() ?? null);
        setProfileLoaded(true);
      },
      (err) => {
        setError(err.message);
        setProfileLoaded(true);
      },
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
        name:
          userExercises.get(s.exerciseId)?.name ??
          getMasterExercise(s.exerciseId)?.name ??
          s.exerciseId,
        targetSets: 0,
        repRangeLow: 0,
        repRangeHigh: 0,
        order: nextOrder++,
      });
    });

    return planned;
  }, [session, program, userExercises]);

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
      // Defensive clamp — the picker already offers only 1 to 10 but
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
    (input: { exerciseId: string }) => {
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
    if (!navigator.onLine) {
      setFinishError("Finishing needs a connection. Your sets are safe until then.");
      return;
    }
    if (pendingSets.length > 0) {
      setFinishError("Your newest sets are still syncing. Try again in a moment.");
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

      // The page now shows the finished workout.
      document.body.scrollTo({ top: 0 });
    } catch (err) {
      console.error("Finishing the workout failed", err);
      setFinishError("Couldn't finish the workout. Try again.");
    } finally {
      setFinishing(false);
    }
  }, [user?.uid, sessionId, session, finishing, pendingSets.length]);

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
  // What is on screen
  // ---------------------------------------------------------------------------
  // Until one is picked, the current exercise is the first unfinished one.
  // Logging a set picks its exercise, so the screen does not jump ahead.
  const [pickedId, setPickedId] = useState<string | null>(null);
  // Set when more sets than planned are wanted, until one is logged.
  const [oneMore, setOneMore] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editOpenForSet, setEditOpenForSet] = useState(false);
  const [editingSet, setEditingSet] = useState<EditableSet | null>(null);
  const [confirmingFinish, setConfirmingFinish] = useState(false);
  const [slowSync, setSlowSync] = useState(false);

  const isWaiting = pendingSets.length > 0;
  useEffect(() => {
    if (!isWaiting) {
      setSlowSync(false);
      return;
    }
    const timer = window.setTimeout(() => setSlowSync(true), SLOW_SYNC_MS);
    return () => window.clearTimeout(timer);
  }, [isWaiting]);

  const pickerPool = useMemo(
    () => buildPickerPool([...userExercises].map(([id, ex]) => ({ id, ex }))),
    [userExercises],
  );

  const unitSystem = profile?.unitSystem ?? "metric";
  const inProgress = session?.status === "in_progress" && !setConflict;
  useHideTabBar(inProgress);

  const setCountOf = (exerciseId: string) => setsByExercise.get(exerciseId)?.length ?? 0;
  const isExerciseDone = ({ exerciseId, targetSets }: PlannedExercise) =>
    targetSets > 0 && setCountOf(exerciseId) >= targetSets;
  const current =
    plannedExercises.find(({ exerciseId }) => exerciseId === pickedId) ??
    plannedExercises.find((exercise) => !isExerciseDone(exercise)) ??
    plannedExercises[0];
  const next = plannedExercises.find(
    (exercise) => exercise !== current && exercise.targetSets > 0 && !isExerciseDone(exercise),
  );
  const loggedCount = plannedExercises.reduce(
    (sum, { exerciseId }) => sum + setCountOf(exerciseId),
    0,
  );
  const plannedCount = plannedExercises.reduce((sum, { targetSets }) => sum + targetSets, 0);
  const leftCount = plannedExercises.reduce(
    (sum, { exerciseId, targetSets }) => sum + Math.max(0, targetSets - setCountOf(exerciseId)),
    0,
  );
  const waitingIds = new Set(pendingSets.map(({ id }) => id));
  const waitingSets = pendingSets.map(({ set }) => set).filter((set) => !isPlaceholderSet(set));

  const selectExercise = (exerciseId: string) => {
    setPickedId(exerciseId);
    setOneMore(false);
    document.body.scrollTo({ top: 0 });
  };
  const askToFinish = () => {
    setFinishError(null);
    if (leftCount > 0) setConfirmingFinish(true);
    else void handleFinish();
  };

  const canFixDate =
    session?.status === "completed" &&
    session.localDate !== actualDate &&
    !isPastEditWindow(session);
  const menu: RowAction[] = inProgress
    ? [
        { label: "Edit plan", Icon: Pencil, onSelect: () => setEditOpen(true), opensDialog: true },
        { label: "Add exercise", Icon: Plus, onSelect: () => setAdding(true), opensDialog: true },
        { label: "Finish workout", Icon: Flag, onSelect: askToFinish, opensDialog: true },
      ]
    : canFixDate
      ? [
          {
            label: `Move to today, ${longDate(actualDate)}`,
            Icon: CalendarCheck,
            onSelect: () => void fixDateToToday(),
            disabled: dateFixing,
          },
        ]
      : [];

  const header = (
    <header className="flex items-center gap-2">
      <Link
        href="/workout"
        aria-label="Back to Fitness"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#202023] text-white transition-colors hover:bg-[#2a2a2e] focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
      >
        <ChevronLeft aria-hidden="true" className="h-5 w-5" />
      </Link>
      <div className="min-w-0 flex-1">
        <h1 className="line-clamp-2 break-words text-lg font-semibold leading-tight text-white">
          {session?.name ?? "Workout"}
        </h1>
        {session ? (
          <p className="text-sm tabular-nums text-neutral-400">
            {!inProgress
              ? longDate(session.localDate)
              : plannedCount > 0
                ? `${loggedCount} of ${loggedCount + leftCount} sets logged`
                : `${countLabel(loggedCount, "set")} logged`}
          </p>
        ) : null}
      </div>
      {menu.length > 0 ? <RowMenu name="this workout" actions={menu} /> : null}
    </header>
  );

  // Weights wait for the profile, which says whether they are in kg or lb.
  if (!loaded || !session || !profileLoaded) {
    return (
      <div className="space-y-3">
        {header}
        {error ? (
          <InlineError>Couldn&apos;t load this workout. Reload the page to try again.</InlineError>
        ) : loaded && !session ? (
          <p className="text-sm text-neutral-400">
            This workout isn&apos;t here any more.{" "}
            <Link href="/workout" className={CARD_LINK_CLASS}>
              Back to Fitness
            </Link>
          </p>
        ) : (
          <div role="status">
            <span className="sr-only">Loading workout</span>
            <CardSkeleton />
          </div>
        )}
      </div>
    );
  }

  const showWaiting = inProgress
    ? !online || (isWaiting && (slowSync || setSyncError !== ""))
    : isWaiting;
  const facts = [
    session.source === "apple_health" ? "Imported from Apple Watch" : null,
    session.healthKitStatus === "deleted"
      ? "Removed from Apple Health. Its sets are still here."
      : null,
    session.originalLocalDate && session.originalLocalDate !== session.localDate
      ? `Planned for ${longDate(session.originalLocalDate)}`
      : null,
  ].filter(Boolean);

  const currentSets = current ? (setsByExercise.get(current.exerciseId) ?? []) : [];
  const currentDone = current ? isExerciseDone(current) : false;
  const lastSet = currentSets[currentSets.length - 1];
  const lastBest = current ? lastSessionPrefill.get(current.exerciseId) : undefined;
  const suggestion = lastSet ?? lastBest;
  const definition = current ? getExerciseDef(current.exerciseId) : null;

  return (
    // Phones leave room for the fixed bar at the bottom.
    <div className={inProgress ? "space-y-3 pb-40 md:pb-0" : "space-y-3"}>
      {header}
      {error ? (
        <InlineError>Some of this workout couldn&apos;t load. Reload the page to try again.</InlineError>
      ) : null}
      <InlineError>{editError ? "Couldn't save your plan changes. Try again." : null}</InlineError>
      <InlineError>{dateFixError ? "Couldn't change the date. Try again." : null}</InlineError>
      {facts.map((fact) => (
        <p key={fact} className="text-sm text-neutral-400">
          {fact}
        </p>
      ))}
      {session.linkedHealthKitWorkoutUUID ? (
        <Link
          href={`/fitness/activity/health-${session.linkedHealthKitWorkoutUUID}`}
          className={CARD_LINK_CLASS}
        >
          Open the Apple Watch record
        </Link>
      ) : null}
      {showWaiting ? (
        <WaitingSetsNotice
          count={waitingSets.length}
          online={online}
          finishedElsewhere={!inProgress}
          busy={syncingSets}
          error={setSyncError ? "Couldn't sync yet." : ""}
          onRetry={() => setRetrySync((value) => value + 1)}
          onRecover={() => void recoverPendingSets()}
        />
      ) : null}

      {inProgress ? (
        <div className="space-y-3 lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start lg:gap-3 lg:space-y-0">
          <div className="space-y-3">
            {current ? (
              <CurrentExercise
                key={current.exerciseId}
                exercise={current}
                setCount={currentSets.length}
                isDone={currentDone && !oneMore}
                lastBest={lastBest}
                unitSystem={unitSystem}
                gifUrl={definition?.gifUrl}
                instructions={definition?.instructions}
              />
            ) : (
              <p className="text-sm text-neutral-400">
                Nothing is planned for this workout. Add your first exercise below.
              </p>
            )}
            {current && currentSets.length > 0 ? (
              <Card
                id="workout-sets"
                title="Your sets"
                action={
                  online ? (
                    <span className="text-sm text-neutral-400">Tap one to change it</span>
                  ) : null
                }
              >
                <SetList
                  sets={currentSets}
                  unitSystem={unitSystem}
                  waiting={showWaiting ? waitingIds : undefined}
                  onEdit={(set, number) => {
                    setEditingSet({ set, title: `Set ${number} of ${current.name}` });
                    setEditOpenForSet(true);
                  }}
                />
              </Card>
            ) : null}
            <ExerciseList
              exercises={plannedExercises}
              setsByExercise={setsByExercise}
              currentId={current?.exerciseId}
              onSelect={selectExercise}
              onAdd={() => setAdding(true)}
            />
            <button
              type="button"
              disabled={finishing}
              onClick={askToFinish}
              className={`${SOLID_BUTTON_CLASS} w-full`}
            >
              {finishing ? "Finishing..." : "Finish workout"}
            </button>
            <InlineError>{finishError}</InlineError>
          </div>

          {current ? (
            <div className="lg:sticky lg:top-6">
              <Dock label="Log a set">
                {currentDone && !oneMore ? (
                  <DoneActions
                    message={next ? `${current.name} is done.` : "Every planned set is done."}
                    action={next ? "Next exercise" : finishing ? "Finishing..." : "Finish workout"}
                    busy={finishing}
                    onAction={next ? () => selectExercise(next.exerciseId) : askToFinish}
                    onOneMore={() => {
                      setPickedId(current.exerciseId);
                      setOneMore(true);
                    }}
                  />
                ) : (
                  <LogForm
                    // A new form for each set. The unit is part of it: a weight
                    // typed in kg must never be read as lb.
                    key={`${unitSystem}-${current.exerciseId}-${currentSets.length}`}
                    unitSystem={unitSystem}
                    setNumber={currentSets.length + 1}
                    suggestedKg={suggestion?.weightKg}
                    suggestedReps={suggestion?.reps ?? (current.repRangeLow || undefined)}
                    aim={repRange(current, "–") || undefined}
                    onLog={async (set) => {
                      await handleLogSet({ exerciseId: current.exerciseId, ...set });
                      setPickedId(current.exerciseId);
                      setOneMore(false);
                    }}
                  />
                )}
                <InlineError>{currentDone && !next ? finishError : null}</InlineError>
              </Dock>
            </div>
          ) : null}
        </div>
      ) : (
        <>
          {waitingSets.length > 0 ? (
            <Card id="waiting-sets" title="Sets on this device">
              <SetList
                sets={waitingSets}
                unitSystem={unitSystem}
                waiting={waitingIds}
                waitingLabel="Not saved yet"
              />
            </Card>
          ) : null}
          {session.status === "in_progress" ? null : (
            <FinishedWorkout
              session={session}
              exercises={plannedExercises}
              setsByExercise={
                new Map(
                  [...setsByExercise].flatMap(([id, sets]) => {
                    const saved = sets.filter((set) => !waitingIds.has(set.clientId ?? ""));
                    return saved.length > 0 ? [[id, saved] as const] : [];
                  }),
                )
              }
              unitSystem={unitSystem}
            />
          )}
        </>
      )}

      <EditSetDialog
        open={editOpenForSet}
        editing={editingSet}
        unitSystem={unitSystem}
        online={online}
        onSave={handleEditSet}
        onDelete={handleDeleteSet}
        onClose={() => setEditOpenForSet(false)}
      />
      <ConfirmDialog
        open={confirmingFinish}
        title="Finish now?"
        description={`${countLabel(leftCount, "planned set")} ${leftCount === 1 ? "is" : "are"} not logged yet. The ones you did are kept.`}
        confirmLabel="Finish workout"
        cancelLabel="Keep going"
        onConfirm={() => {
          setConfirmingFinish(false);
          void handleFinish();
        }}
        onCancel={() => setConfirmingFinish(false)}
      />
      {user?.uid ? (
        <ExerciseSwapPicker
          open={adding}
          uid={user.uid}
          pool={pickerPool}
          excludeIds={plannedExercises.map(({ exerciseId }) => exerciseId)}
          onPick={(exerciseId) => {
            handleQuickAdd({ exerciseId });
            setAdding(false);
            selectExercise(exerciseId);
          }}
          onCancel={() => setAdding(false)}
        />
      ) : null}
      <EditPlannedExercisesDialog
        open={editOpen}
        title="Edit this session"
        sessionName={session.name}
        sessionId={session.programSessionId}
        initial={editInitial}
        loggedExerciseIds={loggedExerciseIds}
        onSave={handleEditSave}
        onCancel={() => setEditOpen(false)}
      />
      <SaveSwapPrompt
        open={!!programSaveDraft}
        sessionName={programSaveDraft?.sessionName ?? ""}
        error={programSaveError}
        busy={savingSwap}
        onYes={handleSwapYes}
        onNo={handleSwapNo}
      />
    </div>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  type QuerySnapshot,
} from "firebase/firestore";
import { useAuth } from "@/lib/auth/useAuth";
import { fitnessHealthMetricPath, profilePath, programPath, sessionsPath } from "@/lib/db/paths";
import type { FitnessHealthMetricsDoc, Profile, ProgramDoc, SessionDoc } from "@/lib/db/types";
import { computeLocalDate, getRotationView } from "@/lib/workout/scheduling";
import {
  Dumbbell,
  Navigation,
  Trophy,
  Activity,
  Flame,
  Clock,
  Settings2,
  PlayCircle,
  Route,
  Users,
  type LucideIcon,
} from "lucide-react";
import CompassLoader from "@/components/ui/CompassLoader";
import RunLoggerModal from "@/components/fitness/RunLoggerModal";
import SportsLoggerModal from "@/components/fitness/SportsLoggerModal";
import FitnessGoalsForm from "@/components/fitness/FitnessGoalsForm";
import FitnessTabs from "@/components/fitness/FitnessTabs";
import ResumeBanner from "@/components/workout/ResumeBanner";
import clsx from "clsx";
import {
  completedRows,
  fourWeekTrend,
  weekDays,
  weekStart,
  weekTotals,
} from "@/lib/fitness/overview";

type RecentRow = { id: string; session: SessionDoc };
const RECENT_LIMIT = 250;

function formatWeekRange(start: string, end: string): string {
  const first = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`);
  const month = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });
  const firstLabel = `${month.format(first)} ${first.getUTCDate()}`;
  const lastLabel = first.getUTCMonth() === last.getUTCMonth() && first.getUTCFullYear() === last.getUTCFullYear()
    ? String(last.getUTCDate())
    : `${month.format(last)} ${last.getUTCDate()}`;
  return `${firstLabel}–${lastLabel}, ${last.getUTCFullYear()}`;
}

function timestampToDate(ts: unknown): Date | null {
  if (!ts) return null;
  const t = ts as { toDate?: () => Date };
  if (typeof t.toDate !== "function") return null;
  try {
    return t.toDate();
  } catch {
    return null;
  }
}

function ActivityRingStat({
  label,
  value,
  unit,
  goal,
  Icon,
}: {
  label: string;
  value: number;
  unit: string;
  goal?: number;
  Icon: LucideIcon;
}) {
  const radius = 17;
  const circumference = 2 * Math.PI * radius;
  const progress = goal ? Math.min(value / goal, 1) : 0;
  return (
    <div role="img" aria-label={`${label}: ${value} ${unit}${goal ? `, ${Math.round(progress * 100)} percent of weekly goal` : ", no weekly goal set"}`} className="flex min-h-24 min-w-0 flex-col items-center justify-center gap-1.5 rounded-2xl border border-border bg-panel px-1.5 py-2.5 sm:min-h-28 sm:gap-2">
      <div className="relative h-11 w-11 shrink-0 sm:h-12 sm:w-12">
        <svg viewBox="0 0 44 44" className="h-full w-full -rotate-90" aria-hidden="true">
          <circle cx="22" cy="22" r={radius} fill="none" stroke="rgb(63 63 70)" strokeWidth="3" />
          {goal ? <circle cx="22" cy="22" r={radius} fill="none" stroke="rgb(251 146 60)" strokeWidth="3" strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={circumference * (1 - progress)} /> : null}
        </svg>
        <Icon className="absolute left-1/2 top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 text-orange-300" aria-hidden="true" />
      </div>
      <p className="truncate text-xs font-medium leading-tight text-neutral-100 sm:text-sm">{label}</p>
    </div>
  );
}

export default function FitnessPage() {
  const router = useRouter();
  const { user } = useAuth();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [program, setProgram] = useState<ProgramDoc | null>(null);
  const [programLoaded, setProgramLoaded] = useState(false);

  const [recent, setRecent] = useState<RecentRow[] | null>(null);
  const [recentLoaded, setRecentLoaded] = useState(false);
  const [inProgress, setInProgress] = useState<RecentRow | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [runModalOpen, setRunModalOpen] = useState(false);
  const [sportsModalOpen, setSportsModalOpen] = useState(false);
  const [selectedWeekStart, setSelectedWeekStart] = useState<string | null>(null);
  const [selectedDayDate, setSelectedDayDate] = useState<string | null>(null);
  const [healthMetrics, setHealthMetrics] = useState<FitnessHealthMetricsDoc | null>(null);
  const [healthMetricsLoaded, setHealthMetricsLoaded] = useState(false);
  const [startingWorkout, setStartingWorkout] = useState(false);
  const [startWorkoutError, setStartWorkoutError] = useState("");

  useEffect(() => {
    if (!user?.uid) return;
    const unsub = onSnapshot(
      profilePath(user.uid),
      (snap) => setProfile(snap.data() ?? null),
      (err) => setLoadError(err.message),
    );
    return () => unsub();
  }, [user?.uid]);

  useEffect(() => {
    if (!user?.uid) return;
    const unsub = onSnapshot(
      programPath(user.uid),
      (snap) => {
        setProgram(snap.data() ?? null);
        setProgramLoaded(true);
      },
      (err) => {
        setLoadError(err.message);
        setProgramLoaded(true);
      },
    );
    return () => unsub();
  }, [user?.uid]);

  useEffect(() => {
    if (!user?.uid) return;
    const q = query(
      sessionsPath(user.uid),
      orderBy("date", "desc"),
      limit(RECENT_LIMIT),
    );
    const unsub = onSnapshot(
      q,
      (snap: QuerySnapshot<SessionDoc>) => {
        const rows = snap.docs.map((d) => ({ id: d.id, session: d.data() }));
        setRecent(rows);
        setRecentLoaded(true);
        const inProg = rows.find((r) => r.session.status === "in_progress");
        setInProgress(inProg ?? null);
      },
      (err) => {
        setLoadError(err.message);
        setRecent([]);
        setRecentLoaded(true);
      },
    );
    return () => unsub();
  }, [user?.uid]);

  const localDate = useMemo(() => {
    const tz = profile?.timezone || "UTC";
    return computeLocalDate(new Date(), tz);
  }, [profile?.timezone]);

  useEffect(() => {
    const syncWeek = () => {
      const requested = new URLSearchParams(window.location.search).get("week");
      const valid = requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) ? weekStart(requested) : null;
      setSelectedWeekStart(valid ?? weekStart(localDate));
    };
    syncWeek();
    window.addEventListener("popstate", syncWeek);
    return () => window.removeEventListener("popstate", syncWeek);
  }, [localDate]);

  const rotation = useMemo(() => {
    if (!programLoaded || !recentLoaded) return null;
    const map = new Map<string, Date>();
    if (!program || program.sessions.length === 0) {
      return getRotationView(program, map);
    }
    const idSet = new Set(program.sessions.map((s) => s.id));

    for (const row of recent ?? []) {
      const s = row.session;
      if (s.status && s.status !== "completed") continue;
      if (s.activityType && s.activityType !== "weight_lifting") continue;
      if (!s.programSessionId || !idSet.has(s.programSessionId)) continue;
      if (map.has(s.programSessionId)) continue;

      const completedAt =
        timestampToDate(s.startedAt) ??
        timestampToDate(s.finishedAt) ??
        timestampToDate(s.date) ??
        timestampToDate(s.createdAt);
      if (completedAt) map.set(s.programSessionId, completedAt);
    }
    return getRotationView(program, map);
  }, [program, programLoaded, recent, recentLoaded]);

  const currentTotals = useMemo(
    () => weekTotals(recent ?? [], selectedWeekStart ?? weekStart(localDate)),
    [recent, localDate, selectedWeekStart],
  );
  const currentWeek = useMemo(
    () => weekDays(recent ?? [], selectedWeekStart ?? localDate, program),
    [recent, localDate, program, selectedWeekStart],
  );
  const selectedDay = currentWeek.find((day) => day.date === selectedDayDate)
    ?? currentWeek.find((day) => day.date === localDate)
    ?? currentWeek[0];
  const healthMetricDate = selectedDay?.date ?? localDate;
  useEffect(() => {
    if (!user?.uid) {
      setHealthMetrics(null);
      setHealthMetricsLoaded(true);
      return;
    }
    setHealthMetrics(null);
    setHealthMetricsLoaded(false);
    return onSnapshot(
      fitnessHealthMetricPath(user.uid, healthMetricDate),
      (snapshot) => {
        setHealthMetrics(snapshot.data() ?? null);
        setHealthMetricsLoaded(true);
      },
      (error) => {
        setHealthMetrics(null);
        setHealthMetricsLoaded(true);
        setLoadError(error.message);
      },
    );
  }, [user?.uid, healthMetricDate]);
  const selectedDayStats = useMemo(() => {
    const sessions = selectedDay?.completed ?? [];
    const strengthSessions = sessions.filter((row) => !row.session.activityType || row.session.activityType === "weight_lifting").length;
    const runningKm = Math.round(sessions.reduce((sum, row) => sum + (row.session.activityType === "running" ? row.session.distanceKm ?? 0 : 0), 0) * 10) / 10;
    const sportsMinutes = sessions.reduce((sum, row) => sum + (row.session.activityType === "sports" ? row.session.durationMin ?? 0 : 0), 0);
    return { strengthSessions, runningKm, sportsMinutes };
  }, [selectedDay]);
  const trend = useMemo(
    () => fourWeekTrend(recent ?? [], selectedWeekStart ?? localDate),
    [recent, localDate, selectedWeekStart],
  );
  const maxTrendSessions = Math.max(1, ...trend.map((week) => week.sessions));
  const completedRecent = useMemo(() => completedRows(recent ?? []), [recent]);

  const navigateWeek = useCallback((offset: number) => {
    const base = selectedWeekStart ?? weekStart(localDate);
    const [year, month, day] = base.split("-").map(Number);
    const next = new Date(Date.UTC(year, month - 1, day + offset * 7)).toISOString().slice(0, 10);
    setSelectedWeekStart(next);
    setSelectedDayDate(null);
    router.replace(`/fitness?week=${next}`, { scroll: false });
  }, [selectedWeekStart, localDate, router]);

  const startWorkout = useCallback(async (kind: "planned" | "freestyle", date = localDate, slotId?: string) => {
    if (!user?.uid) return;
    const planned = slotId
      ? program?.sessions.find((session) => session.id === slotId) ?? null
      : rotation?.next ?? null;
    if (kind === "planned" && !planned) return;
    setStartingWorkout(true);
    setStartWorkoutError("");
    const ref = doc(sessionsPath(user.uid));
    const payload: Partial<SessionDoc> = {
      localDate: date,
      originalLocalDate: date,
      name: kind === "freestyle" ? "Freestyle workout" : planned!.name,
      source: "compass",
      activityType: "weight_lifting",
      ...(kind === "planned" ? { programSessionId: planned!.id } : { plannedExercises: [] }),
      status: "in_progress",
      sets: [],
      date: serverTimestamp() as unknown as SessionDoc["date"],
      startedAt: serverTimestamp() as unknown as SessionDoc["startedAt"],
      createdAt: serverTimestamp() as unknown as SessionDoc["createdAt"],
      updatedAt: serverTimestamp() as unknown as SessionDoc["updatedAt"],
    };
    try {
      const write = setDoc(ref, payload as SessionDoc);
      if (navigator.onLine) await write;
      else void write.catch((cause) => console.warn("Offline scheduled workout start failed:", cause));
      if (navigator.onLine) router.push(`/workout/${ref.id}`);
      else window.location.assign(`/workout/offline?id=${encodeURIComponent(ref.id)}`);
      setStartingWorkout(false);
    } catch (cause) {
      setStartWorkoutError(cause instanceof Error ? cause.message : "Could not start this workout.");
      setStartingWorkout(false);
    }
  }, [user?.uid, program, rotation, localDate, router]);

  return (
    <section className="pb-12 text-neutral-100">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">Fitness Hub</h1>
        </div>
        <Link
          href="/workout/program"
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-panel px-3 text-xs font-medium text-neutral-100 transition-colors hover:bg-panel2"
        >
          <Settings2 className="h-3.5 w-3.5 text-accent" />
          <span className="hidden sm:inline">Program Settings</span>
        </Link>
      </div>

      <FitnessTabs active="overview" />

      {loadError && (
        <div className="mt-3 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
          {loadError}
        </div>
      )}

      {user?.uid && (
        <div className="mt-4">
          <ResumeBanner uid={user.uid} inProgress={inProgress} />
        </div>
      )}

      <section aria-labelledby="fitness-week-heading" className="mt-5">
        <div className="flex items-center justify-between gap-2">
          <h2 id="fitness-week-heading" className="text-base font-semibold">
            {currentWeek[0] ? new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${currentWeek[0].date}T00:00:00Z`)) : ""}
          </h2>
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={() => navigateWeek(-1)} className="min-h-11 min-w-11 rounded-md border border-border" aria-label="Previous week">‹</button>
            <button type="button" onClick={() => navigateWeek(1)} className="min-h-11 min-w-11 rounded-md border border-border" aria-label="Next week">›</button>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-7 gap-1.5 lg:hidden" aria-label="Days this week">
          {currentWeek.map((day) => {
            const selected = selectedDay?.date === day.date;
            const status = day.completed.length > 0
              ? `${day.completed.length} completed`
              : day.inProgress.length > 0
                ? "In progress"
                : day.plannedName
                  ? `Planned: ${day.plannedName}`
                  : "No activity";
            return (
              <button
                key={day.date}
                type="button"
                onClick={() => setSelectedDayDate(day.date)}
                aria-pressed={selected}
                aria-label={`${day.day} ${day.date}${day.date === localDate ? ", today" : ""}: ${status}`}
                className={clsx(
                  "flex min-h-16 min-w-0 flex-col items-center justify-center rounded-md border bg-panel px-0.5 py-2 text-center",
                  selected ? "border-orange-400 bg-orange-500/5 text-neutral-100" : "border-border text-muted",
                )}
              >
                <span className="text-[11px] font-medium leading-none sm:text-xs">{day.day}</span>
                <span className="mt-1.5 text-base font-semibold leading-none tabular-nums">{Number(day.date.slice(-2))}</span>
                <span aria-hidden="true" className={clsx(
                  "mt-2 h-1.5 w-1.5 rounded-full",
                  day.completed.length > 0 ? "bg-orange-400" : day.inProgress.length > 0 ? "bg-amber-400" : day.plannedName ? "bg-neutral-400" : "bg-neutral-700",
                )} />
              </button>
            );
          })}
        </div>
        {selectedDay ? (
          <div className="mt-2 lg:hidden">
            <h3 className="mb-1.5 text-xs font-semibold text-neutral-100">
              {selectedDay.day} {Number(selectedDay.date.slice(8))}{selectedDay.date === localDate ? " · Today" : ""}
            </h3>
            <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
              <ActivityRingStat label="Strength" value={selectedDayStats.strengthSessions} unit="sess" goal={profile?.fitnessGoals?.strengthSessions} Icon={Dumbbell} />
              <ActivityRingStat label="Running" value={selectedDayStats.runningKm} unit="km" goal={profile?.fitnessGoals?.runningKm} Icon={Navigation} />
              <ActivityRingStat label="Sports" value={selectedDayStats.sportsMinutes} unit="min" goal={profile?.fitnessGoals?.sportsMinutes} Icon={Trophy} />
            </div>
            {selectedDay.inProgress[0]?.id ? (
              <Link href={`/workout/${selectedDay.inProgress[0].id}`} className="mt-1 inline-flex min-h-11 items-center text-sm font-medium text-accent">Resume workout</Link>
            ) : selectedDay.plannedSessionId ? (
              <button type="button" onClick={() => void startWorkout("planned", selectedDay.date, selectedDay.plannedSessionId!)} className="mt-1 min-h-11 text-left text-sm font-medium text-accent">Start {selectedDay.plannedName}</button>
            ) : null}
          </div>
        ) : null}
        <div className="mt-3 hidden gap-2 lg:grid lg:grid-cols-7">
          {currentWeek.map((day) => {
            const today = day.date === localDate;
            const completed = day.completed.length;
            return (
              <div
                key={day.date}
                className={clsx(
                  "min-h-28 min-w-32 flex-1 rounded-lg border bg-panel p-3",
                  today ? "border-accent" : "border-border",
                )}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <strong className="text-sm font-semibold">{day.day}</strong>
                  <span className="text-xs text-muted">{day.date.slice(5)}</span>
                </div>
                <p className={clsx("mt-5 text-xs", completed ? "text-neutral-100" : "text-muted")}>
                  {completed > 0 ? `${completed} completed` : day.inProgress.length > 0 ? "In progress" : day.plannedName ? `Planned: ${day.plannedName}` : "No activity"}
                </p>
                {day.inProgress[0]?.id ? (
                  <Link href={`/workout/${day.inProgress[0].id}`} className="mt-2 inline-flex min-h-11 items-center text-xs font-medium text-accent hover:underline">
                    Resume workout
                  </Link>
                ) : day.plannedSessionId ? (
                  <button type="button" onClick={() => void startWorkout("planned", day.date, day.plannedSessionId!)} className="mt-2 min-h-11 text-left text-xs font-medium text-accent hover:underline">
                    Start {day.plannedName}
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="next-workout-heading" className="mt-4 rounded-2xl border border-border bg-panel p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="next-workout-heading" className="text-xs font-medium text-muted">Next workout</h2>
            <p className="mt-1 text-lg font-semibold text-neutral-100">{rotation?.next?.name ?? "No program session planned"}</p>
          </div>
          <Link href="/workout/program" className="inline-flex min-h-11 items-center text-xs font-medium text-muted hover:text-neutral-100">Program settings</Link>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {rotation?.next ? (
            <button type="button" onClick={() => void startWorkout("planned")} disabled={startingWorkout} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md bg-accent px-4 text-sm font-semibold text-neutral-950 disabled:opacity-50">
              <PlayCircle className="h-4 w-4" />{startingWorkout ? "Starting…" : "Start workout"}
            </button>
          ) : (
            <Link href="/workout/program" className="inline-flex min-h-12 items-center justify-center rounded-md bg-accent px-4 text-sm font-semibold text-neutral-950">Choose a program</Link>
          )}
          <button type="button" onClick={() => void startWorkout("freestyle")} disabled={startingWorkout} className="inline-flex min-h-12 items-center justify-center rounded-md border border-border bg-bg px-4 text-sm font-medium text-neutral-100 disabled:opacity-50">Start freestyle</button>
        </div>
        {startWorkoutError ? <p role="alert" className="mt-2 text-xs text-red-300">{startWorkoutError}</p> : null}
        <div className="mt-3 grid grid-cols-2 gap-2 border-t border-border pt-3">
          <button type="button" onClick={() => setRunModalOpen(true)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-border px-3 text-sm font-medium text-neutral-100 hover:bg-panel2"><Route className="h-4 w-4 text-accent" />Log run</button>
          <button type="button" onClick={() => setSportsModalOpen(true)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-border px-3 text-sm font-medium text-neutral-100 hover:bg-panel2"><Users className="h-4 w-4 text-accent" />Log sport</button>
        </div>
      </section>

      <section aria-labelledby="weekly-snapshot-heading" className="mt-4 rounded-2xl border border-border bg-panel p-4">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="weekly-snapshot-heading" className="text-sm font-semibold">Weekly snapshot</h2>
          <span className="text-xs text-muted">{formatWeekRange(currentWeek[0].date, currentWeek[6].date)}</span>
        </div>
        <dl className="mt-3 grid grid-cols-3 divide-x divide-border">
          <div className="pr-2"><dt className="text-[11px] leading-tight text-muted">Sessions</dt><dd className="mt-1 text-lg font-semibold tabular-nums">{currentTotals.sessions}</dd></div>
          <div className="px-2"><dt className="text-[11px] leading-tight text-muted">Active time</dt><dd className="mt-1 text-lg font-semibold tabular-nums">{currentTotals.activeMinutes}<span className="ml-1 text-xs font-normal text-muted">min</span></dd></div>
          <div className="pl-2"><dt className="text-[11px] leading-tight text-muted">Run distance</dt><dd className="mt-1 text-lg font-semibold tabular-nums">{currentTotals.runningKm}<span className="ml-1 text-xs font-normal text-muted">km</span></dd></div>
        </dl>
        <div className="mt-4 border-t border-border pt-3">
          <h3 className="text-xs font-medium text-muted">Sessions over four weeks</h3>
          <div className="mt-2 grid grid-cols-3 gap-2 text-[11px] text-muted">
            <span>Strength {currentTotals.strength}</span>
            <span>Runs {currentTotals.running}</span>
            <span>Sports {currentTotals.sports}</span>
          </div>
          <div className="mt-2 grid grid-cols-4 gap-2">
            {trend.map((week) => (
              <div key={week.start} className="min-w-0">
                <div className="flex h-9 items-end border-b border-border"><div className="w-full rounded-t-sm bg-orange-400" style={{ height: week.sessions === 0 ? "0px" : `${Math.max(3, (week.sessions / maxTrendSessions) * 32)}px` }} /></div>
                <p className="mt-1 text-[10px] tabular-nums text-muted">{week.start.slice(5)}</p>
                <p className="text-xs tabular-nums text-neutral-100">{week.sessions}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section aria-labelledby="health-snapshot-heading" className="mt-4 rounded-2xl border border-border bg-panel p-4">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="health-snapshot-heading" className="text-sm font-semibold">Health snapshot</h2>
          <span className="text-xs text-muted">{healthMetricDate}</span>
        </div>
        {healthMetricsLoaded && healthMetrics ? (
          <>
            <dl className="mt-3 grid grid-cols-3 divide-x divide-border">
              <div className="pr-2">
                <dt className="text-[11px] leading-tight text-muted">Steps</dt>
                <dd className="mt-1 text-lg font-semibold tabular-nums">{healthMetrics.steps?.toLocaleString() ?? "—"}</dd>
              </div>
              <div className="px-2">
                <dt className="text-[11px] leading-tight text-muted">Avg HR</dt>
                <dd className="mt-1 text-lg font-semibold tabular-nums">{healthMetrics.averageHeartRateBpm ?? "—"}{healthMetrics.averageHeartRateBpm !== undefined ? <span className="ml-1 text-xs font-normal text-muted">bpm</span> : null}</dd>
              </div>
              <div className="pl-2">
                <dt className="text-[11px] leading-tight text-muted">Resting HR</dt>
                <dd className="mt-1 text-lg font-semibold tabular-nums">{healthMetrics.restingHeartRateBpm ?? "—"}{healthMetrics.restingHeartRateBpm !== undefined ? <span className="ml-1 text-xs font-normal text-muted">bpm</span> : null}</dd>
              </div>
            </dl>
            <p className="mt-3 border-t border-border pt-2 text-[11px] text-muted">
              Apple Health · steps use Watch-first, iPhone fallback to limit overlap.
            </p>
          </>
        ) : healthMetricsLoaded ? (
          <p className="mt-3 text-xs leading-5 text-muted">
            No Apple Health metrics for this day yet. Enable Step Count, Heart Rate, and Resting Heart Rate in Conduit, then run its on-demand sync. <Link href="/settings#integrations" className="text-orange-300 hover:underline">Open integration settings</Link>
          </p>
        ) : (
          <p className="mt-3 text-xs text-muted">Loading Apple Health metrics…</p>
        )}
      </section>

      <nav aria-label="Activity details" className="mt-4 divide-y divide-border rounded-2xl border border-border bg-panel px-3">
        <Link href="/fitness/weight-lifting" className="flex min-h-12 items-center justify-between gap-3 text-sm hover:text-accent"><span>Strength</span><span className="text-xs tabular-nums text-muted">{currentTotals.strength} this week →</span></Link>
        <Link href="/fitness/running" className="flex min-h-12 items-center justify-between gap-3 text-sm hover:text-accent"><span>Running</span><span className="text-xs tabular-nums text-muted">{currentTotals.running} this week →</span></Link>
        <Link href="/fitness/sports" className="flex min-h-12 items-center justify-between gap-3 text-sm hover:text-accent"><span>Sports</span><span className="text-xs tabular-nums text-muted">{currentTotals.sports} this week →</span></Link>
      </nav>

      {user?.uid ? <FitnessGoalsForm uid={user.uid} goals={profile?.fitnessGoals} /> : null}

      <div className="mt-6">
        <h2 className="text-base font-semibold">Recent activity</h2>

        {!recentLoaded ? (
          <CompassLoader mode="card" size="md" label="Loading activity stream..." />
        ) : completedRecent.length === 0 ? (
          <div className="mt-3 rounded-2xl border border-border bg-panel p-6 text-center">
            <Activity className="mx-auto h-8 w-8 text-muted/50" />
            <p className="mt-2 text-sm font-semibold text-neutral-300">No activity logged yet</p>
            <p className="mt-1 text-xs text-muted">Pick an activity above to record your first workout.</p>
          </div>
        ) : (
          <div className="mt-3 flex flex-col gap-2.5">
            {completedRecent.slice(0, 10).map(({ id, session }) => {
              const actType = session.activityType ?? "weight_lifting";
              const isRun = actType === "running";
              const isSports = actType === "sports";

              return (
                <div
                  key={id}
                  className="flex flex-col gap-3 rounded-lg border border-border bg-panel p-3.5 transition-colors hover:bg-panel2 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className={clsx(
                        "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg",
                        isRun
                          ? "bg-cyan-500/15 text-cyan-400"
                          : isSports
                          ? "bg-purple-500/15 text-purple-400"
                          : "bg-orange-500/15 text-orange-300"
                      )}
                    >
                      {isRun ? (
                        <Navigation className="h-5 w-5" />
                      ) : isSports ? (
                        <Trophy className="h-5 w-5" />
                      ) : (
                        <Dumbbell className="h-5 w-5" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-semibold text-neutral-100">
                          {session.name}
                        </span>
                        <span
                          className={clsx(
                            "rounded-md border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider",
                            isRun
                              ? "bg-cyan-500/10 text-cyan-300 border-cyan-500/20"
                              : isSports
                              ? "bg-purple-500/10 text-purple-300 border-purple-500/20"
                              : "bg-orange-500/10 text-orange-300 border-orange-500/20"
                          )}
                        >
                          {isRun ? "Run" : isSports ? "Sports" : "Strength"}
                        </span>
                        {session.source === "apple_health" || session.linkedHealthKitWorkoutUUID ? <span className="text-[10px] text-muted">{session.source === "apple_health" ? (session.healthKitLinkStatus === "needs_review" ? "Apple Watch · link needed" : "Apple Watch") : "Apple Watch linked"}</span> : null}
                        {session.healthKitStatus === "deleted" ? <span className="text-[10px] text-muted">Removed in Health</span> : null}
                      </div>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                        <span>{session.localDate}</span>
                        {session.durationMin && (
                          <>
                            <span>•</span>
                            <span className="flex items-center gap-1">
                              <Clock className="h-3 w-3 text-muted" />
                              {session.durationMin} min
                            </span>
                          </>
                        )}
                        {session.distanceKm && (
                          <>
                            <span>•</span>
                            <span className="text-cyan-300 font-medium">{session.distanceKm} km</span>
                          </>
                        )}
                      </p>
                    </div>
                  </div>

                  {session.caloriesBurned && (
                    <div className="sm:text-right">
                      <span className="flex items-center gap-1 text-xs font-semibold text-neutral-200">
                        <Flame className="h-3.5 w-3.5 text-amber-400" />
                        {session.caloriesBurned} kcal
                      </span>
                    </div>
                  )}
                  <Link
                    href={session.source === "apple_health" || isRun || isSports ? `/fitness/activity/${id}` : `/workout/${id}`}
                    className="text-xs font-medium text-accent hover:underline"
                  >
                    View details
                  </Link>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <RunLoggerModal
        open={runModalOpen}
        onClose={() => setRunModalOpen(false)}
        timezone={profile?.timezone}
      />

      <SportsLoggerModal
        open={sportsModalOpen}
        onClose={() => setSportsModalOpen(false)}
        timezone={profile?.timezone}
      />
    </section>
  );
}

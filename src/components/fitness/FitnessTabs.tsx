"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { limit, onSnapshot, orderBy, query } from "firebase/firestore";
import { Dumbbell, Footprints, Navigation, Settings2, Trophy } from "lucide-react";
import { useAuth } from "@/lib/auth/useAuth";
import { profilePath, programPath, sessionsPath } from "@/lib/db/paths";
import type { Profile, ProgramDoc, SessionDoc } from "@/lib/db/types";
import { computeLocalDate } from "@/lib/workout/scheduling";
import { weekDays, weekStart, weekTotals } from "@/lib/fitness/overview";

const TABS = [
  { id: "overview", label: "Overview", href: "/fitness" },
  { id: "strength", label: "Strength", href: "/fitness/weight-lifting" },
  { id: "running", label: "Running", href: "/fitness/running" },
  { id: "sports", label: "Sports", href: "/fitness/sports" },
] as const;

export type FitnessTabId = (typeof TABS)[number]["id"];
type SessionRow = { id: string; session: SessionDoc };

function TabLinks({ active, week }: { active: FitnessTabId; week: string | null }) {
  return (
    <nav aria-label="Fitness sections" className="mt-4 grid grid-cols-4 border-b border-border">
      {TABS.map((tab) => {
        const selected = tab.id === active;
        const href = week ? `${tab.href}?week=${week}` : tab.href;
        return <Link key={tab.id} href={href} aria-current={selected ? "page" : undefined} className={`inline-flex min-h-11 items-center justify-center border-b-2 px-1 text-xs font-medium transition-colors sm:text-sm ${selected ? "border-accent text-accent" : "border-transparent text-muted hover:text-neutral-100"}`}>{tab.label}</Link>;
      })}
    </nav>
  );
}

function Ring({ label, value, unit, goal, Icon }: {
  label: string;
  value: number;
  unit: string;
  goal?: number;
  Icon: typeof Dumbbell;
}) {
  const radius = 17;
  const circumference = Math.PI * radius * 2;
  const progress = goal ? Math.min(value / goal, 1) : 0;
  return (
    <div role="img" aria-label={`${label}: ${value} ${unit}${goal ? `, ${Math.round(progress * 100)} percent of weekly goal` : ", no weekly goal set"}`} className="flex min-h-24 flex-col items-center justify-center gap-1.5 rounded-2xl border border-border bg-panel px-1.5 py-2.5 sm:min-h-28">
      <div className="relative h-11 w-11">
        <svg viewBox="0 0 44 44" className="h-full w-full -rotate-90" aria-hidden="true">
          <circle cx="22" cy="22" r={radius} fill="none" stroke="rgb(63 63 70)" strokeWidth="3" />
          {goal ? <circle cx="22" cy="22" r={radius} fill="none" stroke="currentColor" className="text-accent" strokeWidth="3" strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={circumference * (1 - progress)} /> : null}
        </svg>
        <Icon className="absolute left-1/2 top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 text-accent" aria-hidden="true" />
      </div>
      <span className="text-xs font-medium text-neutral-100">{label}</span>
    </div>
  );
}

function weekRange(start: string, end: string): string {
  const first = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`);
  const month = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });
  const left = `${month.format(first)} ${first.getUTCDate()}`;
  const right = first.getUTCMonth() === last.getUTCMonth()
    ? String(last.getUTCDate())
    : `${month.format(last)} ${last.getUTCDate()}`;
  return `${left}–${right}, ${last.getUTCFullYear()}`;
}

export default function FitnessTabs({ active }: { active: FitnessTabId }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [program, setProgram] = useState<ProgramDoc | null>(null);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [week, setWeek] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.uid) return;
    return onSnapshot(profilePath(user.uid), (snapshot) => setProfile(snapshot.data() ?? null));
  }, [user?.uid]);

  useEffect(() => {
    if (!user?.uid || active === "overview") return;
    return onSnapshot(programPath(user.uid), (snapshot) => setProgram(snapshot.data() ?? null));
  }, [user?.uid, active]);

  useEffect(() => {
    if (!user?.uid || active === "overview") return;
    const feed = query(sessionsPath(user.uid), orderBy("date", "desc"), limit(250));
    return onSnapshot(feed, (snapshot) => setSessions(snapshot.docs.map((item) => ({ id: item.id, session: item.data() }))));
  }, [user?.uid, active]);

  const today = useMemo(() => computeLocalDate(new Date(), profile?.timezone ?? "UTC"), [profile?.timezone]);
  useEffect(() => {
    const syncWeek = () => {
      const requested = new URLSearchParams(window.location.search).get("week");
      setWeek(requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) ? weekStart(requested) : weekStart(today));
    };
    syncWeek();
    window.addEventListener("popstate", syncWeek);
    return () => window.removeEventListener("popstate", syncWeek);
  }, [today, pathname]);

  const days = useMemo(() => weekDays(sessions, week ?? today, program), [sessions, week, today, program]);
  const totals = useMemo(() => weekTotals(sessions, week ?? weekStart(today)), [sessions, week, today]);
  const selectedDay = days.find((day) => day.date === today) ?? days[0];
  const selectedStats = useMemo(() => {
    const completed = selectedDay?.completed ?? [];
    return {
      strength: completed.filter(({ session }) => !session.activityType || session.activityType === "weight_lifting").length,
      running: Math.round(completed.reduce((sum, { session }) => sum + (session.activityType === "running" ? session.distanceKm ?? 0 : 0), 0) * 10) / 10,
      walking: completed.filter(({ session }) => session.activityType === "walking").length,
      sports: completed.reduce((sum, { session }) => sum + (session.activityType === "sports" ? session.durationMin ?? 0 : 0), 0),
    };
  }, [selectedDay]);

  function navigateWeek(amount: number) {
    const base = week ?? weekStart(today);
    const [year, month, day] = base.split("-").map(Number);
    const next = new Date(Date.UTC(year, month - 1, day + amount * 7)).toISOString().slice(0, 10);
    setWeek(next);
    router.replace(`${pathname}?week=${next}`, { scroll: false });
  }

  return (
    <>
      {active !== "overview" ? (
        <section className="mb-3 text-neutral-100" aria-label="Fitness Hub summary">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">Fitness Hub</h1>
            <Link href="/workout/program" className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-panel px-3 text-xs text-neutral-100">
              <Settings2 className="h-3.5 w-3.5 text-accent" /><span className="hidden sm:inline">Program Settings</span>
            </Link>
          </div>
          <TabLinks active={active} week={week} />
          <div className="mt-3 flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">{new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${days[0]?.date ?? today}T00:00:00Z`))}</h2>
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={() => navigateWeek(-1)} aria-label="Previous week" className="min-h-11 min-w-11 rounded-md border border-border">‹</button>
              <button type="button" onClick={() => navigateWeek(1)} aria-label="Next week" className="min-h-11 min-w-11 rounded-md border border-border">›</button>
            </div>
          </div>
          <div className="mt-2 grid grid-cols-7 gap-1.5" aria-label="Fitness week">
            {days.map((day) => {
              const marked = day.completed.length > 0;
              const current = day.date === today;
              return <div key={day.date} className={`flex min-h-14 flex-col items-center justify-center rounded-md border bg-panel px-0.5 py-1.5 ${current ? "border-accent" : "border-border"}`}>
                <span className="text-[10px] text-muted">{day.day}</span><span className="mt-1 text-sm font-semibold tabular-nums">{Number(day.date.slice(-2))}</span>
                <span className={`mt-1 h-1.5 w-1.5 rounded-full ${marked ? "bg-accent" : day.inProgress.length ? "bg-amber-400" : "bg-neutral-700"}`} />
              </div>;
            })}
          </div>
          <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            <Ring label="Strength" value={selectedStats.strength} unit="sessions" goal={profile?.fitnessGoals?.strengthSessions} Icon={Dumbbell} />
            <Ring label="Running" value={selectedStats.running} unit="km" goal={profile?.fitnessGoals?.runningKm} Icon={Navigation} />
            <Ring label="Walks" value={selectedStats.walking} unit="sessions" Icon={Footprints} />
            <Ring label="Sports" value={selectedStats.sports} unit="min" goal={profile?.fitnessGoals?.sportsMinutes} Icon={Trophy} />
          </div>
          <div className="mt-2 flex justify-between gap-3 rounded-lg bg-panel px-3 py-2 text-xs">
            <span><strong className="text-neutral-100">{totals.sessions}</strong> <span className="text-muted">sessions</span></span>
            <span><strong className="text-neutral-100">{totals.activeMinutes}</strong> <span className="text-muted">active min</span></span>
            <span><strong className="text-neutral-100">{totals.runningKm}</strong> <span className="text-muted">run km</span></span>
          </div>
        </section>
      ) : null}
      {active === "overview" ? (
        <TabLinks active={active} week={week} />
      ) : null}
    </>
  );
}

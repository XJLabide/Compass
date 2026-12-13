"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { deleteField, getDoc, onSnapshot, serverTimestamp, updateDoc } from "firebase/firestore";
import { useAuth } from "@/lib/auth/useAuth";
import { useActiveDay } from "@/lib/day/ActiveDayProvider";
import { getFirebaseAuth } from "@/lib/firebase";
import { sessionPath } from "@/lib/db/paths";
import type { MatchOutcome, SessionDoc } from "@/lib/db/types";
import { isPastEditWindow } from "@/lib/workout/recovery";
import { activityName, activityType } from "@/lib/fitness/overview";

function formatLapDuration(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = Math.round(totalSeconds % 60);
  return minutes + ":" + String(seconds).padStart(2, "0");
}

export default function FitnessActivityPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const { actualDate } = useActiveDay();
  const [session, setSession] = useState<SessionDoc | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [duration, setDuration] = useState("");
  const [distance, setDistance] = useState("");
  const [averageBpm, setAverageBpm] = useState("");
  const [minimumBpm, setMinimumBpm] = useState("");
  const [peakBpm, setPeakBpm] = useState("");
  const [calories, setCalories] = useState("");
  const [notes, setNotes] = useState("");
  const [score, setScore] = useState("");
  const [outcome, setOutcome] = useState("none");
  const [candidateLabels, setCandidateLabels] = useState<Record<string, string>>({});
  const [linkSaving, setLinkSaving] = useState(false);
  const [linkMessage, setLinkMessage] = useState("");

  async function fixDateToToday() {
    if (!user?.uid || !id || !session || isPastEditWindow(session)) return;
    try {
      await updateDoc(sessionPath(user.uid, id), {
        originalLocalDate: session.originalLocalDate ?? session.localDate,
        localDate: actualDate,
        ...(session.source === "apple_health" ? { healthKitDateOverride: true } : {}),
        updatedAt: serverTimestamp(),
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not correct the session date.");
    }
  }

  useEffect(() => {
    if (!user?.uid || !id) return;
    let active = true;
    const unsubscribe = onSnapshot(sessionPath(user.uid, id), (snapshot) => {
      const data = snapshot.data() ?? null;
      setSession(data);
      setLoaded(true);
      if (!data) return;
      setName(activityName(data));
      setDate(data.localDate);
      setDuration(data.durationMin?.toString() ?? "");
      setDistance(data.distanceKm?.toString() ?? "");
      setAverageBpm(data.averageHeartRateBpm?.toString() ?? "");
      setMinimumBpm(data.minHeartRateBpm?.toString() ?? "");
      setPeakBpm(data.maxHeartRateBpm?.toString() ?? "");
      setCalories(data.caloriesBurned?.toString() ?? "");
      setNotes(data.notes ?? "");
      setScore(data.score ?? "");
      setOutcome(data.matchOutcome ?? "none");
      const candidates = data.healthKitLinkCandidates ?? [];
      void Promise.all(candidates.map(async (candidateId) => {
        const candidate = await getDoc(sessionPath(user.uid, candidateId));
        const candidateData = candidate.data();
        return candidateData
          ? [candidateId, (candidateData.name ?? "Compass session") + " · " + candidateData.localDate] as const
          : [candidateId, "Compass session · " + candidateId.slice(0, 8)] as const;
      })).then((entries) => {
        if (active) setCandidateLabels(Object.fromEntries(entries));
      }).catch(() => {
        if (active) setCandidateLabels({});
      });
    }, (cause) => { setError(cause.message); setLoaded(true); });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [user?.uid, id]);

  async function saveHealthKitLink(compassSessionId: string | null) {
    if (!user || !session?.healthKitWorkoutUUID) return;
    setLinkSaving(true);
    setLinkMessage("");
    setError("");
    try {
      const idToken = await getFirebaseAuth().currentUser?.getIdToken();
      if (!idToken) throw new Error("Sign in to update workout links.");
      const response = await fetch("/api/fitness/conduit/link", {
        method: "POST",
        headers: { Authorization: "Bearer " + idToken, "Content-Type": "application/json" },
        body: JSON.stringify({ workoutUUID: session.healthKitWorkoutUUID, sessionId: compassSessionId }),
      });
      const result = await response.json().catch(() => ({})) as { error?: string; linked?: boolean };
      if (!response.ok) throw new Error(result.error ?? "Could not update the workout link.");
      setLinkMessage(result.linked ? "Workout records linked." : "Kept as separate workout records.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update the workout link.");
    } finally {
      setLinkSaving(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user?.uid || !id || !session || activityType(session) === "weight_lifting") return;
    if (date !== session.localDate && isPastEditWindow(session)) {
      setError("This session is older than 48 hours and can no longer be moved.");
      return;
    }
    const durationMin = Number(duration);
    const distanceKm = distance ? Number(distance) : undefined;
    const avg = averageBpm ? Number(averageBpm) : undefined;
    const min = minimumBpm ? Number(minimumBpm) : undefined;
    const peak = peakBpm ? Number(peakBpm) : undefined;
    const energy = calories ? Number(calories) : undefined;
    if (!name.trim() || !date || !Number.isFinite(durationMin) || durationMin <= 0 || durationMin > 1440 ||
      (distanceKm !== undefined && (!Number.isFinite(distanceKm) || distanceKm < 0)) ||
      (avg !== undefined && (!Number.isInteger(avg) || avg < 30 || avg > 250)) ||
      (min !== undefined && (!Number.isInteger(min) || min < 30 || min > 250)) ||
      (peak !== undefined && (!Number.isInteger(peak) || peak < 30 || peak > 250)) ||
      (min !== undefined && avg !== undefined && min > avg) ||
      (avg !== undefined && peak !== undefined && peak < avg) ||
      (min !== undefined && peak !== undefined && min > peak) ||
      (energy !== undefined && (!Number.isFinite(energy) || energy < 0))) {
      setError("Check the name, date, duration, distance, and optional measurements.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const patch: Partial<SessionDoc> = {
        name: name.trim(), localDate: date, durationMin, notes: notes.trim(),
        durationSeconds: durationMin * 60,
        updatedAt: serverTimestamp() as unknown as SessionDoc["updatedAt"],
      };
      if (session.source === "apple_health" && name.trim() !== activityName(session)) {
        patch.healthKitNameOverride = true;
        if (activityType(session) === "sports") patch.healthKitActivityOverride = true;
      }
      if (date !== session.localDate) patch.originalLocalDate = session.originalLocalDate ?? session.localDate;
      if (date !== session.localDate && session.source === "apple_health") patch.healthKitDateOverride = true;
      if (activityType(session) === "running" || activityType(session) === "walking") {
        patch.distanceKm = distanceKm ?? 0;
        patch.paceMinPerKm = activityType(session) === "running" && distanceKm && distanceKm > 0
          ? Math.round((durationMin / distanceKm) * 100) / 100
          : deleteField() as unknown as SessionDoc["paceMinPerKm"];
      } else if (activityType(session) === "sports") {
        patch.sportName = name.trim();
        patch.score = score.trim();
        patch.matchOutcome = outcome as MatchOutcome;
        patch.gameType = outcome === "none" ? "casual" : "match";
      }
      patch.averageHeartRateBpm = (avg ?? deleteField()) as SessionDoc["averageHeartRateBpm"];
      patch.minHeartRateBpm = (min ?? deleteField()) as SessionDoc["minHeartRateBpm"];
      patch.maxHeartRateBpm = (peak ?? deleteField()) as SessionDoc["maxHeartRateBpm"];
      patch.caloriesBurned = (energy ?? deleteField()) as SessionDoc["caloriesBurned"];
      await updateDoc(sessionPath(user.uid, id), patch);
      router.push("/fitness");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save activity.");
    } finally {
      setSaving(false);
    }
  }

  if (!loaded) return <p className="text-sm text-muted">Loading activity…</p>;
  if (!session) return <p className="text-sm text-muted">Activity not found.</p>;
  const currentActivityType = activityType(session);
  if (currentActivityType === "weight_lifting") {
    if (session.source === "apple_health") {
      return (
        <section className="max-w-xl pb-12 text-neutral-100">
          <Link href="/fitness" className="text-sm text-muted hover:text-neutral-100">← Back to Fitness</Link>
          <h1 className="mt-5 text-2xl font-semibold">{session.name}</h1>
          <p className="mt-1 text-xs text-muted">Apple Watch workout · HealthKit ID {session.healthKitWorkoutUUID}</p>
          <p className="mt-1 text-xs text-muted">Source {session.healthKitSourceName ?? "Unknown"} · {session.healthKitSourceProductType ?? "Device not reported"} · {session.healthKitSourceBundleIdentifier ?? "Bundle ID not reported"}</p>
          {session.healthKitStatus === "deleted" ? <p role="status" className="mt-3 rounded-md border border-border bg-panel px-3 py-2 text-sm text-muted">Removed from Apple Health. This Compass record and its linked workout are preserved.</p> : null}
          <div className="mt-4 grid grid-cols-2 gap-3 rounded-lg border border-border bg-panel p-3 text-sm">
            <p><span className="text-muted">Date</span><br />{session.localDate}</p>
            <p><span className="text-muted">Duration</span><br />{session.durationMin ?? 0} min</p>
            {session.distanceKm !== undefined ? <p><span className="text-muted">Distance</span><br />{session.distanceKm.toFixed(2)} km</p> : null}
            {session.caloriesBurned !== undefined ? <p><span className="text-muted">Energy</span><br />{session.caloriesBurned.toLocaleString(undefined, { maximumFractionDigits: 2 })} kcal</p> : null}
            {session.averageHeartRateBpm !== undefined ? <p><span className="text-muted">Average BPM</span><br />{session.averageHeartRateBpm}</p> : null}
            {session.minHeartRateBpm !== undefined ? <p><span className="text-muted">Minimum BPM</span><br />{session.minHeartRateBpm}</p> : null}
            {session.maxHeartRateBpm !== undefined ? <p><span className="text-muted">Peak BPM</span><br />{session.maxHeartRateBpm}</p> : null}
          </div>
          {session.healthKitLinkStatus === "needs_review" ? (
            <section className="mt-4 rounded-lg border border-border bg-panel p-3">
              <h2 className="text-sm font-semibold">Possible matching Compass workout</h2>
              <p className="mt-1 text-xs text-muted">Choose a match or keep both workout records separate.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {(session.healthKitLinkCandidates ?? []).map((candidateId) => (
                  <button key={candidateId} type="button" disabled={linkSaving} onClick={() => void saveHealthKitLink(candidateId)} className="min-h-10 rounded-md border border-border px-3 text-xs font-medium text-neutral-100 disabled:opacity-50">
                    {candidateLabels[candidateId] ?? "Compass session · " + candidateId.slice(0, 8)}
                  </button>
                ))}
                <button type="button" disabled={linkSaving} onClick={() => void saveHealthKitLink(null)} className="min-h-10 rounded-md border border-border px-3 text-xs text-muted disabled:opacity-50">Keep separate</button>
              </div>
              {linkMessage ? <p role="status" className="mt-2 text-xs text-muted">{linkMessage}</p> : null}
            </section>
          ) : null}
          {session.linkedSessionId ? <p className="mt-4 text-sm">Linked Compass session: <Link className="text-orange-300 hover:underline" href={"/workout/" + session.linkedSessionId}>Open strength session</Link></p> : null}
          {session.notes ? <p className="mt-4 whitespace-pre-wrap text-sm text-neutral-300">{session.notes}</p> : null}
        </section>
      );
    }
    return <p><Link href={`/workout/${id}`} className="text-accent">Open strength session</Link></p>;
  }

  return (
    <section className="max-w-xl pb-12 text-neutral-100">
      <Link href="/fitness" className="text-sm text-muted hover:text-neutral-100">← Back to Fitness</Link>
      <h1 className="mt-5 text-2xl font-semibold">Edit {currentActivityType === "running" ? "run" : currentActivityType === "walking" ? "walk" : "sport"}</h1>
      {session.source === "apple_health" ? <p className="mt-1 text-xs text-muted">Imported from Apple Watch · HealthKit ID {session.healthKitWorkoutUUID}</p> : null}
      {session.source === "apple_health" ? <p className="mt-1 text-xs text-muted">Source {session.healthKitSourceName ?? "Unknown"} · {session.healthKitSourceProductType ?? "Device not reported"} · {session.healthKitSourceBundleIdentifier ?? "Bundle ID not reported"}</p> : null}
      {currentActivityType === "running" && session.runSplits?.length ? (
        <section className="mt-4 rounded-lg border border-border bg-panel p-3">
          <h2 className="text-sm font-semibold">Watch laps</h2>
          <ul className="mt-2 divide-y divide-border">
            {session.runSplits.map((split) => (
              <li key={split.index} className="flex items-center justify-between py-2 text-sm">
                <span className="text-muted">Lap {split.index}</span>
                <span className="font-medium tabular-nums">{formatLapDuration(split.durationSeconds)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {session.healthKitStatus === "deleted" ? <p role="status" className="mt-3 rounded-md border border-border bg-panel px-3 py-2 text-sm text-muted">Removed from Apple Health. This Compass record and its notes are preserved.</p> : null}
      {session.source === "apple_health" && session.healthKitLinkStatus === "needs_review" ? (
        <section className="mt-4 rounded-lg border border-border bg-panel p-3">
          <h2 className="text-sm font-semibold">Possible matching Compass workout</h2>
          <p className="mt-1 text-xs text-muted">Choose a match or keep both workout records separate.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {(session.healthKitLinkCandidates ?? []).map((candidateId) => (
              <button key={candidateId} type="button" disabled={linkSaving} onClick={() => void saveHealthKitLink(candidateId)} className="min-h-10 rounded-md border border-border px-3 text-xs font-medium text-neutral-100 disabled:opacity-50">
                {candidateLabels[candidateId] ?? "Compass session · " + candidateId.slice(0, 8)}
              </button>
            ))}
            <button type="button" disabled={linkSaving} onClick={() => void saveHealthKitLink(null)} className="min-h-10 rounded-md border border-border px-3 text-xs text-muted disabled:opacity-50">Keep separate</button>
          </div>
          {linkMessage ? <p role="status" className="mt-2 text-xs text-muted">{linkMessage}</p> : null}
        </section>
      ) : null}
      {session.source === "apple_health" && session.linkedSessionId ? (
        <p className="mt-3 text-xs text-muted">Linked Compass workout: <Link className="text-orange-300 hover:underline" href={"/fitness/activity/" + session.linkedSessionId}>Open linked workout</Link></p>
      ) : null}
      {session.source !== "apple_health" && session.linkedHealthKitWorkoutUUID ? (
        <p className="mt-3 text-xs text-muted">Apple Watch record: <Link className="text-orange-300 hover:underline" href={"/fitness/activity/health-" + session.linkedHealthKitWorkoutUUID}>Open imported record</Link></p>
      ) : null}
      {linkMessage && session.healthKitLinkStatus !== "needs_review" ? <p role="status" className="mt-2 text-xs text-muted">{linkMessage}</p> : null}
      {session.status === "completed" && session.localDate !== actualDate && !isPastEditWindow(session) ? (
        <button type="button" onClick={() => void fixDateToToday()} className="mt-2 min-h-11 text-sm font-medium text-accent hover:underline">Fix date to today</button>
      ) : null}
      {session.originalLocalDate && session.originalLocalDate !== session.localDate ? (
        <p className="mt-1 text-xs text-muted">Originally assigned {session.originalLocalDate}</p>
      ) : null}
      <form onSubmit={save} className="mt-5 space-y-4">
        <label className="block text-sm">{currentActivityType === "sports" ? "Sport" : "Name"}
          <input required maxLength={80} value={name} onChange={(event) => setName(event.target.value)} className="mt-1 block h-11 w-full rounded-md border border-border bg-panel px-3" />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm">Date<input required type="date" value={date} onChange={(event) => setDate(event.target.value)} className="mt-1 block h-11 w-full rounded-md border border-border bg-panel px-3" /></label>
          <label className="block text-sm">Duration (min)<input required type="number" min="1" max="1440" inputMode="numeric" value={duration} onChange={(event) => setDuration(event.target.value)} className="mt-1 block h-11 w-full rounded-md border border-border bg-panel px-3" /></label>
        </div>
        {currentActivityType === "running" || currentActivityType === "walking" ? (
          <label className="block text-sm">Distance (km)<input type="number" min="0" step="0.01" inputMode="decimal" value={distance} onChange={(event) => setDistance(event.target.value)} className="mt-1 block h-11 w-full rounded-md border border-border bg-panel px-3" /></label>
        ) : currentActivityType === "sports" ? (
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm">Match result<select value={outcome} onChange={(event) => setOutcome(event.target.value)} className="mt-1 block h-11 w-full rounded-md border border-border bg-panel px-3"><option value="none">None</option><option value="win">Win</option><option value="loss">Loss</option><option value="draw">Draw</option></select></label>
            <label className="block text-sm">Score<input value={score} onChange={(event) => setScore(event.target.value)} className="mt-1 block h-11 w-full rounded-md border border-border bg-panel px-3" /></label>
          </div>
        ) : null}
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm">Average BPM<input type="number" min="30" max="250" inputMode="numeric" value={averageBpm} onChange={(event) => setAverageBpm(event.target.value)} className="mt-1 block h-11 w-full rounded-md border border-border bg-panel px-3" /></label>
          <label className="block text-sm">Minimum BPM<input type="number" min="30" max="250" inputMode="numeric" value={minimumBpm} onChange={(event) => setMinimumBpm(event.target.value)} className="mt-1 block h-11 w-full rounded-md border border-border bg-panel px-3" /></label>
          <label className="block text-sm">Peak BPM<input type="number" min="30" max="250" inputMode="numeric" value={peakBpm} onChange={(event) => setPeakBpm(event.target.value)} className="mt-1 block h-11 w-full rounded-md border border-border bg-panel px-3" /></label>
        </div>
        <label className="block text-sm">Energy (kcal)<input type="number" min="0" inputMode="numeric" value={calories} onChange={(event) => setCalories(event.target.value)} className="mt-1 block h-11 w-full rounded-md border border-border bg-panel px-3" /></label>
        <label className="block text-sm">Notes<textarea rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} className="mt-1 block w-full rounded-md border border-border bg-panel px-3 py-2" /></label>
        {error ? <p role="alert" className="text-sm text-red-300">{error}</p> : null}
        <button type="submit" disabled={saving} className="min-h-11 rounded-md bg-accent px-4 text-sm font-semibold text-neutral-950 disabled:opacity-50">{saving ? "Saving…" : "Save activity"}</button>
      </form>
    </section>
  );
}

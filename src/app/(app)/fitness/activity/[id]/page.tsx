"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { deleteField, onSnapshot, serverTimestamp, updateDoc } from "firebase/firestore";
import { useAuth } from "@/lib/auth/useAuth";
import { useActiveDay } from "@/lib/day/ActiveDayProvider";
import { sessionPath } from "@/lib/db/paths";
import type { MatchOutcome, SessionDoc } from "@/lib/db/types";
import { isPastEditWindow } from "@/lib/workout/recovery";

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
  const [peakBpm, setPeakBpm] = useState("");
  const [calories, setCalories] = useState("");
  const [notes, setNotes] = useState("");
  const [score, setScore] = useState("");
  const [outcome, setOutcome] = useState("none");

  async function fixDateToToday() {
    if (!user?.uid || !id || !session || isPastEditWindow(session)) return;
    try {
      await updateDoc(sessionPath(user.uid, id), {
        originalLocalDate: session.originalLocalDate ?? session.localDate,
        localDate: actualDate,
        updatedAt: serverTimestamp(),
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not correct the session date.");
    }
  }

  useEffect(() => {
    if (!user?.uid || !id) return;
    return onSnapshot(sessionPath(user.uid, id), (snapshot) => {
      const data = snapshot.data() ?? null;
      setSession(data);
      setLoaded(true);
      if (!data) return;
      setName(data.activityType === "sports" ? data.sportName ?? data.name : data.name);
      setDate(data.localDate);
      setDuration(data.durationMin?.toString() ?? "");
      setDistance(data.distanceKm?.toString() ?? "");
      setAverageBpm(data.averageHeartRateBpm?.toString() ?? "");
      setPeakBpm(data.maxHeartRateBpm?.toString() ?? "");
      setCalories(data.caloriesBurned?.toString() ?? "");
      setNotes(data.notes ?? "");
      setScore(data.score ?? "");
      setOutcome(data.matchOutcome ?? "none");
    }, (cause) => { setError(cause.message); setLoaded(true); });
  }, [user?.uid, id]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user?.uid || !id || !session || session.activityType === "weight_lifting") return;
    if (date !== session.localDate && isPastEditWindow(session)) {
      setError("This session is older than 48 hours and can no longer be moved.");
      return;
    }
    const durationMin = Number(duration);
    const distanceKm = distance ? Number(distance) : undefined;
    const avg = averageBpm ? Number(averageBpm) : undefined;
    const peak = peakBpm ? Number(peakBpm) : undefined;
    const energy = calories ? Number(calories) : undefined;
    if (!name.trim() || !date || !Number.isFinite(durationMin) || durationMin <= 0 || durationMin > 1440 ||
      (distanceKm !== undefined && (!Number.isFinite(distanceKm) || distanceKm < 0)) ||
      (avg !== undefined && (!Number.isInteger(avg) || avg < 30 || avg > 250)) ||
      (peak !== undefined && (!Number.isInteger(peak) || peak < 30 || peak > 250)) ||
      (avg !== undefined && peak !== undefined && peak < avg) ||
      (energy !== undefined && (!Number.isFinite(energy) || energy < 0))) {
      setError("Check the name, date, duration, distance, and optional measurements.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const patch: Partial<SessionDoc> = {
        name: name.trim(), localDate: date, durationMin, notes: notes.trim(),
        updatedAt: serverTimestamp() as unknown as SessionDoc["updatedAt"],
      };
      if (session.source === "apple_health" && session.activityType === "sports" && name.trim() !== (session.sportName ?? session.name)) {
        patch.healthKitActivityOverride = true;
      }
      if (date !== session.localDate) patch.originalLocalDate = session.originalLocalDate ?? session.localDate;
      if (session.activityType === "running") {
        patch.distanceKm = distanceKm ?? 0;
        patch.paceMinPerKm = distanceKm && distanceKm > 0 ? Math.round((durationMin / distanceKm) * 100) / 100 : 0;
      } else {
        patch.sportName = name.trim();
        patch.score = score.trim();
        patch.matchOutcome = outcome as MatchOutcome;
        patch.gameType = outcome === "none" ? "casual" : "match";
      }
      patch.averageHeartRateBpm = (avg ?? deleteField()) as SessionDoc["averageHeartRateBpm"];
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
  if (session.activityType === "weight_lifting" || !session.activityType) {
    return <p><Link href={`/workout/${id}`} className="text-accent">Open strength session</Link></p>;
  }

  return (
    <section className="max-w-xl pb-12 text-neutral-100">
      <Link href="/fitness" className="text-sm text-muted hover:text-neutral-100">← Back to Fitness</Link>
      <h1 className="mt-5 text-2xl font-semibold">Edit {session.activityType === "running" ? "run" : "sport"}</h1>
      {session.source === "apple_health" ? <p className="mt-1 text-xs text-muted">Imported from Apple Watch · HealthKit ID {session.healthKitWorkoutUUID}</p> : null}
      {session.healthKitStatus === "deleted" ? <p role="status" className="mt-3 rounded-md border border-border bg-panel px-3 py-2 text-sm text-muted">Removed from Apple Health. This Compass record and its notes are preserved.</p> : null}
      {session.status === "completed" && session.localDate !== actualDate && !isPastEditWindow(session) ? (
        <button type="button" onClick={() => void fixDateToToday()} className="mt-2 min-h-11 text-sm font-medium text-accent hover:underline">Fix date to today</button>
      ) : null}
      {session.originalLocalDate && session.originalLocalDate !== session.localDate ? (
        <p className="mt-1 text-xs text-muted">Originally assigned {session.originalLocalDate}</p>
      ) : null}
      <form onSubmit={save} className="mt-5 space-y-4">
        <label className="block text-sm">{session.activityType === "sports" ? "Sport" : "Name"}
          <input required maxLength={80} value={name} onChange={(event) => setName(event.target.value)} className="mt-1 block h-11 w-full rounded-md border border-border bg-panel px-3" />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm">Date<input required type="date" value={date} onChange={(event) => setDate(event.target.value)} className="mt-1 block h-11 w-full rounded-md border border-border bg-panel px-3" /></label>
          <label className="block text-sm">Duration (min)<input required type="number" min="1" max="1440" inputMode="numeric" value={duration} onChange={(event) => setDuration(event.target.value)} className="mt-1 block h-11 w-full rounded-md border border-border bg-panel px-3" /></label>
        </div>
        {session.activityType === "running" ? (
          <label className="block text-sm">Distance (km)<input type="number" min="0" step="0.01" inputMode="decimal" value={distance} onChange={(event) => setDistance(event.target.value)} className="mt-1 block h-11 w-full rounded-md border border-border bg-panel px-3" /></label>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm">Match result<select value={outcome} onChange={(event) => setOutcome(event.target.value)} className="mt-1 block h-11 w-full rounded-md border border-border bg-panel px-3"><option value="none">None</option><option value="win">Win</option><option value="loss">Loss</option><option value="draw">Draw</option></select></label>
            <label className="block text-sm">Score<input value={score} onChange={(event) => setScore(event.target.value)} className="mt-1 block h-11 w-full rounded-md border border-border bg-panel px-3" /></label>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm">Average BPM<input type="number" min="30" max="250" inputMode="numeric" value={averageBpm} onChange={(event) => setAverageBpm(event.target.value)} className="mt-1 block h-11 w-full rounded-md border border-border bg-panel px-3" /></label>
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

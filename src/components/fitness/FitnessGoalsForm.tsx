"use client";

import { useEffect, useState, type FormEvent } from "react";
import { serverTimestamp, updateDoc } from "firebase/firestore";
import { profilePath } from "@/lib/db/paths";
import type { Profile } from "@/lib/db/types";

type Goals = NonNullable<Profile["fitnessGoals"]>;

export default function FitnessGoalsForm({ uid, goals }: { uid: string; goals?: Goals }) {
  const [strength, setStrength] = useState("");
  const [running, setRunning] = useState("");
  const [sports, setSports] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    setStrength(goals?.strengthSessions?.toString() ?? "");
    setRunning(goals?.runningKm?.toString() ?? "");
    setSports(goals?.sportsMinutes?.toString() ?? "");
  }, [goals?.strengthSessions, goals?.runningKm, goals?.sportsMinutes]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: Goals = {};
    if (strength) next.strengthSessions = Number(strength);
    if (running) next.runningKm = Number(running);
    if (sports) next.sportsMinutes = Number(sports);
    if (
      (next.strengthSessions !== undefined && (!Number.isInteger(next.strengthSessions) || next.strengthSessions < 1 || next.strengthSessions > 14)) ||
      (next.runningKm !== undefined && (!Number.isFinite(next.runningKm) || next.runningKm < 0.1 || next.runningKm > 1000)) ||
      (next.sportsMinutes !== undefined && (!Number.isInteger(next.sportsMinutes) || next.sportsMinutes < 1 || next.sportsMinutes > 10080))
    ) {
      setMessage("Enter a valid positive target, or leave a field blank.");
      return;
    }
    setSaving(true);
    setMessage("");
    try {
      await updateDoc(profilePath(uid), { fitnessGoals: next, updatedAt: serverTimestamp() });
      setMessage("Weekly targets saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save targets.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <details className="mt-5 rounded-lg border border-border bg-panel p-4">
      <summary className="cursor-pointer text-sm font-medium text-neutral-100">Weekly targets</summary>
      <p className="mt-2 text-xs text-muted">Optional. Leave any target blank to track without a goal.</p>
      <form onSubmit={save} className="mt-4 grid gap-3 sm:grid-cols-3">
        <label className="text-xs text-muted">Strength sessions
          <input type="number" min="1" max="14" step="1" inputMode="numeric" value={strength} onChange={(event) => setStrength(event.target.value)} className="mt-1 block h-11 w-full rounded-md border border-border bg-bg px-3 text-sm text-neutral-100" />
        </label>
        <label className="text-xs text-muted">Running distance (km)
          <input type="number" min="0.1" max="1000" step="0.1" inputMode="decimal" value={running} onChange={(event) => setRunning(event.target.value)} className="mt-1 block h-11 w-full rounded-md border border-border bg-bg px-3 text-sm text-neutral-100" />
        </label>
        <label className="text-xs text-muted">Sports time (min)
          <input type="number" min="1" max="10080" step="1" inputMode="numeric" value={sports} onChange={(event) => setSports(event.target.value)} className="mt-1 block h-11 w-full rounded-md border border-border bg-bg px-3 text-sm text-neutral-100" />
        </label>
        <div className="flex items-center gap-3 sm:col-span-3">
          <button type="submit" disabled={saving} className="min-h-11 rounded-md bg-accent px-4 text-sm font-semibold text-neutral-950 disabled:opacity-50">{saving ? "Saving…" : "Save targets"}</button>
          {message ? <p role="status" className="text-xs text-muted">{message}</p> : null}
        </div>
      </form>
    </details>
  );
}

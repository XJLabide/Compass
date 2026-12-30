import { deleteField, serverTimestamp, type UpdateData } from "firebase/firestore";

import type { LocalDate, MatchOutcome, SessionDoc } from "@/lib/db/types";
import { activityName, activityType } from "@/lib/fitness/overview";
import { isPastEditWindow } from "@/lib/workout/recovery";

export interface ActivityDraft {
  name: string;
  date: LocalDate;
  minutes: string;
  km: string;
  averageBpm: string;
  minimumBpm: string;
  peakBpm: string;
  calories: string;
  notes: string;
  score: string;
  outcome: MatchOutcome;
}

const text = (value: number | undefined) => value?.toString() ?? "";

export function activityDraft(session: SessionDoc): ActivityDraft {
  return {
    name: activityName(session),
    date: session.localDate,
    minutes: text(session.durationMin),
    km: text(session.distanceKm),
    averageBpm: text(session.averageHeartRateBpm),
    minimumBpm: text(session.minHeartRateBpm),
    peakBpm: text(session.maxHeartRateBpm),
    calories: text(session.caloriesBurned),
    notes: session.notes ?? "",
    score: session.score ?? "",
    outcome: session.matchOutcome ?? "none",
  };
}

const optional = (value: string) => (value.trim() === "" ? undefined : Number(value));

/**
 * Turns an edited activity into the fields to save. Only what was changed is
 * checked and saved, so exact numbers from a watch survive other edits.
 */
export function activityChanges(
  session: SessionDoc,
  draft: ActivityDraft,
): { error: string } | { changes: UpdateData<SessionDoc> } {
  const before = activityDraft(session);
  const changed = (key: keyof ActivityDraft) => draft[key] !== before[key];
  const kind = activityType(session);
  const isFoot = kind === "running" || kind === "walking";
  const isImported = session.source === "apple_health";
  const changes: UpdateData<SessionDoc> = {};

  const name = draft.name.trim();
  if (!name) return { error: "Enter a name." };
  if (changed("name")) {
    changes.name = name;
    if (kind === "sports") changes.sportName = name;
    if (isImported) {
      changes.healthKitNameOverride = true;
      if (kind === "sports") changes.healthKitActivityOverride = true;
    }
  }

  if (changed("date")) {
    if (!draft.date) return { error: "Choose a date." };
    if (isPastEditWindow(session)) {
      return { error: "It is more than 48 hours old, so its date can't change any more." };
    }
    changes.localDate = draft.date;
    changes.originalLocalDate = session.originalLocalDate ?? session.localDate;
    if (isImported) changes.healthKitDateOverride = true;
  }

  const minutes = optional(draft.minutes);
  const km = optional(draft.km);
  if (changed("minutes")) {
    if (minutes === undefined && !(isFoot && km)) {
      return { error: isFoot ? "Enter a distance or a time." : "Enter how long it took." };
    }
    if (minutes !== undefined && !(minutes > 0 && minutes <= 1440)) {
      return { error: "Enter a time from 1 to 1,440 minutes." };
    }
    changes.durationMin = minutes ?? deleteField();
    changes.durationSeconds = minutes === undefined ? deleteField() : minutes * 60;
  }
  if (isFoot && changed("km")) {
    if (km !== undefined && !(km >= 0)) return { error: "Enter a distance of 0 km or more." };
    changes.distanceKm = km ?? 0;
  }
  if (kind === "running" && (changed("minutes") || changed("km"))) {
    changes.paceMinPerKm =
      km && minutes ? Math.round((minutes / km) * 100) / 100 : deleteField();
  }

  const bpm = {
    averageBpm: "averageHeartRateBpm",
    minimumBpm: "minHeartRateBpm",
    peakBpm: "maxHeartRateBpm",
  } as const;
  let bpmChanged = false;
  for (const [key, field] of Object.entries(bpm) as [keyof typeof bpm, (typeof bpm)[keyof typeof bpm]][]) {
    if (!changed(key)) continue;
    bpmChanged = true;
    const value = optional(draft[key]);
    if (value !== undefined && !(Number.isInteger(value) && value >= 30 && value <= 250)) {
      return { error: "Enter heart rates as whole numbers from 30 to 250." };
    }
    changes[field] = value ?? deleteField();
  }
  if (bpmChanged) {
    const inOrder = [draft.minimumBpm, draft.averageBpm, draft.peakBpm]
      .map(optional)
      .filter((value): value is number => value !== undefined);
    if (inOrder.some((value, index) => index > 0 && value < inOrder[index - 1])) {
      return { error: "The lowest heart rate, the average and the peak must go up in that order." };
    }
  }

  if (changed("calories")) {
    const calories = optional(draft.calories);
    if (calories !== undefined && !(calories >= 0)) return { error: "Enter calories of 0 or more." };
    changes.caloriesBurned = calories ?? deleteField();
  }
  if (changed("notes")) changes.notes = draft.notes.trim();
  if (kind === "sports") {
    if (changed("score")) changes.score = draft.score.trim();
    if (changed("outcome")) {
      changes.matchOutcome = draft.outcome;
      changes.gameType = draft.outcome === "none" ? "casual" : "match";
    }
  }

  if (Object.keys(changes).length > 0) changes.updatedAt = serverTimestamp();
  return { changes };
}

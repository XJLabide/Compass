import { createHash } from "node:crypto";
import {
  FieldValue,
  Timestamp,
  type DocumentData,
  type QueryDocumentSnapshot,
} from "firebase-admin/firestore";

import { getAdminDb } from "@/lib/server/firebaseAdmin";
import type { FitnessActivityType } from "@/lib/db/types";

const WORKOUT_TYPE = "HKWorkoutTypeIdentifier";
const HEART_RATE_TYPE = "HKQuantityTypeIdentifierHeartRate";
const STEP_COUNT_TYPE = "HKQuantityTypeIdentifierStepCount";
const RESTING_HEART_RATE_TYPE = "HKQuantityTypeIdentifierRestingHeartRate";
const ACTIVE_ENERGY_TYPE = "HKQuantityTypeIdentifierActiveEnergyBurned";
const BASAL_ENERGY_TYPE = "HKQuantityTypeIdentifierBasalEnergyBurned";
const SLEEP_ANALYSIS_TYPE = "HKCategoryTypeIdentifierSleepAnalysis";
const ASLEEP_STAGES = new Set(["asleepUnspecified", "asleepCore", "asleepDeep", "asleepREM"]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EXACT_START_DELTA_MINUTES = 8;
const EXACT_DURATION_DELTA_MINUTES = 5;

type ConduitSource = {
  name?: string;
  bundleId?: string;
  productType?: string;
};

type ConduitWorkout = {
  activityType: string;
  durationSeconds: number;
  totalEnergyKcal?: number;
  totalDistanceM?: number;
  avgHeartRateBpm?: number;
  minHeartRateBpm?: number;
  maxHeartRateBpm?: number;
  events?: Array<{ type: string; startUnixMs: string; endUnixMs: string }>;
};

type ConduitSample = {
  uuid: string;
  startUnixMs: string;
  endUnixMs: string;
  source?: ConduitSource;
  workout?: ConduitWorkout;
  quantity?: { value?: number; unit: string };
  category?: { valueName: string };
};

type ConduitBatch = {
  hkTypeId: string;
  samples: ConduitSample[];
  deletedUuids: string[];
};

export type ConduitEnvelope = {
  schemaVersion: "v1";
  batchId: string;
  deviceId: string;
  sentAtUnixMs: string;
  batches: ConduitBatch[];
};

export class ConduitPayloadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConduitPayloadError";
  }
}

export class ConduitSourceVerificationError extends Error {
  constructor() {
    super("Workout source metadata is incomplete; delivery must be verified before import.");
    this.name = "ConduitSourceVerificationError";
  }
}

export type ConduitIngestResult = {
  accepted: number;
  deduped: number;
  deleted: number;
  skippedWorkoutSources: Array<{ name: string; bundleId: string; productType: string }>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function boundedString(value: unknown, field: string, maxLength = 256): string {
  if (typeof value !== "string" || value.length === 0 || value.length > maxLength) {
    throw new ConduitPayloadError(`Invalid ${field}.`);
  }
  return value;
}

function optionalString(value: unknown, field: string, maxLength = 256): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  return boundedString(value, field, maxLength);
}

function epochMilliseconds(value: unknown, field: string): number {
  if (typeof value !== "string" || !/^\d{1,16}$/.test(value)) {
    throw new ConduitPayloadError(`Invalid ${field}.`);
  }
  const milliseconds = Number(value);
  if (!Number.isSafeInteger(milliseconds) || milliseconds < 0 || milliseconds > 8_640_000_000_000_000) {
    throw new ConduitPayloadError(`Invalid ${field}.`);
  }
  return milliseconds;
}

function optionalNumber(
  value: unknown,
  field: string,
  min: number,
  max: number,
): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    throw new ConduitPayloadError(`Invalid ${field}.`);
  }
  return value;
}

function parseSource(value: unknown): ConduitSource | undefined {
  if (value === undefined || value === null) return undefined;
  if (!isRecord(value)) throw new ConduitPayloadError("Invalid sample source.");
  return {
    name: optionalString(value.name, "source.name", 160),
    bundleId: optionalString(value.bundleId, "source.bundleId", 256),
    productType: optionalString(value.productType, "source.productType", 160),
  };
}

function parseWorkoutSample(value: unknown): ConduitSample {
  if (!isRecord(value) || !isRecord(value.workout)) {
    throw new ConduitPayloadError("Invalid workout sample.");
  }
  const workout = value.workout;
  const activityType = boundedString(workout.activityType, "workout.activityType", 80);
  const durationSeconds = optionalNumber(workout.durationSeconds, "workout.durationSeconds", 0, 86_400);
  if (durationSeconds === undefined) throw new ConduitPayloadError("Workout duration is required.");

  const eventsValue = workout.events;
  let events: ConduitWorkout["events"];
  if (eventsValue !== undefined) {
    if (!Array.isArray(eventsValue) || eventsValue.length > 500) {
      throw new ConduitPayloadError("Invalid workout events.");
    }
    events = eventsValue.map((event) => {
      if (!isRecord(event)) throw new ConduitPayloadError("Invalid workout event.");
      const start = boundedString(event.startUnixMs, "event.startUnixMs", 20);
      const end = boundedString(event.endUnixMs, "event.endUnixMs", 20);
      epochMilliseconds(start, "event.startUnixMs");
      epochMilliseconds(end, "event.endUnixMs");
      return {
        type: boundedString(event.type, "event.type", 80),
        startUnixMs: start,
        endUnixMs: end,
      };
    });
  }

  const uuid = boundedString(value.uuid, "sample.uuid", 64);
  if (!UUID_RE.test(uuid)) throw new ConduitPayloadError("Invalid sample UUID.");
  return {
    uuid,
    startUnixMs: boundedString(value.startUnixMs, "sample.startUnixMs", 20),
    endUnixMs: boundedString(value.endUnixMs, "sample.endUnixMs", 20),
    source: parseSource(value.source),
    workout: {
      activityType,
      durationSeconds,
      totalEnergyKcal: optionalNumber(workout.totalEnergyKcal, "workout.totalEnergyKcal", 0, 100_000),
      totalDistanceM: optionalNumber(workout.totalDistanceM, "workout.totalDistanceM", 0, 2_000_000),
      avgHeartRateBpm: optionalNumber(workout.avgHeartRateBpm, "workout.avgHeartRateBpm", 30, 250),
      minHeartRateBpm: optionalNumber(workout.minHeartRateBpm, "workout.minHeartRateBpm", 30, 250),
      maxHeartRateBpm: optionalNumber(workout.maxHeartRateBpm, "workout.maxHeartRateBpm", 30, 250),
      events,
    },
  };
}

function parseQuantitySample(value: unknown, type: string): ConduitSample {
  if (!isRecord(value)) throw new ConduitPayloadError("Invalid quantity sample.");
  if (value.quantity !== undefined && !isRecord(value.quantity)) {
    throw new ConduitPayloadError("Invalid quantity value.");
  }
  const quantity = isRecord(value.quantity) ? value.quantity : {};
  const uuid = boundedString(value.uuid, "sample.uuid", 64);
  if (!UUID_RE.test(uuid)) throw new ConduitPayloadError("Invalid sample UUID.");
  const stepSample = type === STEP_COUNT_TYPE;
  const energySample = type === ACTIVE_ENERGY_TYPE || type === BASAL_ENERGY_TYPE;
  const unit = boundedString(quantity.unit, "quantity.unit", 80);
  if (stepSample && unit !== "count") throw new ConduitPayloadError("Step samples must use count units.");
  if (energySample && unit !== "kcal") throw new ConduitPayloadError("Energy samples must use kcal units.");
  if (!stepSample && !energySample && unit !== "count/min") throw new ConduitPayloadError("Heart-rate samples must use count/min units.");
  return {
    uuid,
    startUnixMs: boundedString(value.startUnixMs, "sample.startUnixMs", 20),
    endUnixMs: boundedString(value.endUnixMs, "sample.endUnixMs", 20),
    source: parseSource(value.source),
    quantity: {
      value: optionalNumber(quantity.value, "quantity.value", 0, stepSample ? 1_000_000 : energySample ? 100_000 : 300),
      unit,
    },
  };
}

function parseSleepSample(value: unknown): ConduitSample {
  if (!isRecord(value) || !isRecord(value.category)) {
    throw new ConduitPayloadError("Invalid sleep sample.");
  }
  const uuid = boundedString(value.uuid, "sample.uuid", 64);
  if (!UUID_RE.test(uuid)) throw new ConduitPayloadError("Invalid sample UUID.");
  const startUnixMs = boundedString(value.startUnixMs, "sample.startUnixMs", 20);
  const endUnixMs = boundedString(value.endUnixMs, "sample.endUnixMs", 20);
  const start = epochMilliseconds(startUnixMs, "sample.startUnixMs");
  const end = epochMilliseconds(endUnixMs, "sample.endUnixMs");
  if (end < start || end - start > 86_400_000) throw new ConduitPayloadError("Invalid sleep interval.");
  return {
    uuid,
    startUnixMs,
    endUnixMs,
    source: parseSource(value.source),
    category: { valueName: boundedString(value.category.valueName, "category.valueName", 80) },
  };
}

export function parseConduitEnvelope(value: unknown): ConduitEnvelope {
  if (!isRecord(value)) throw new ConduitPayloadError("Expected a Conduit JSON object.");
  if (value.schemaVersion !== "v1") throw new ConduitPayloadError("Unsupported Conduit schema version.");
  boundedString(value.batchId, "batchId", 160);
  boundedString(value.deviceId, "deviceId", 160);
  epochMilliseconds(value.sentAtUnixMs, "sentAtUnixMs");

  // Conduit's Test Connection probe intentionally omits `batches`.
  const rawBatches = value.batches === undefined ? [] : value.batches;
  if (!Array.isArray(rawBatches) || rawBatches.length > 100) {
    throw new ConduitPayloadError("Invalid batch list.");
  }
  const batches = rawBatches.map((rawBatch) => {
    if (!isRecord(rawBatch)) throw new ConduitPayloadError("Invalid sample batch.");
    const hkTypeId = boundedString(rawBatch.hkTypeId, "hkTypeId", 160);
    const rawSamples = rawBatch.samples === undefined ? [] : rawBatch.samples;
    const rawDeleted = rawBatch.deletedUuids === undefined ? [] : rawBatch.deletedUuids;
    if (!Array.isArray(rawSamples) || rawSamples.length > 1_000) {
      throw new ConduitPayloadError("Invalid sample list.");
    }
    if (!Array.isArray(rawDeleted) || rawDeleted.length > 2_000) {
      throw new ConduitPayloadError("Invalid deleted UUID list.");
    }
    const samples = hkTypeId === WORKOUT_TYPE
      ? rawSamples.map(parseWorkoutSample)
      : hkTypeId === SLEEP_ANALYSIS_TYPE
        ? rawSamples.map(parseSleepSample)
      : hkTypeId === HEART_RATE_TYPE || hkTypeId === STEP_COUNT_TYPE || hkTypeId === RESTING_HEART_RATE_TYPE || hkTypeId === ACTIVE_ENERGY_TYPE || hkTypeId === BASAL_ENERGY_TYPE
        ? rawSamples.map((sample) => parseQuantitySample(sample, hkTypeId))
        : [];
    const deletedUuids = rawDeleted.map((id) => boundedString(id, "deletedUuids[]", 64));
    if (deletedUuids.some((id) => !UUID_RE.test(id))) {
      throw new ConduitPayloadError("Invalid deleted sample UUID.");
    }
    return { hkTypeId, samples, deletedUuids };
  });

  return {
    schemaVersion: "v1",
    batchId: value.batchId as string,
    deviceId: value.deviceId as string,
    sentAtUnixMs: value.sentAtUnixMs as string,
    batches,
  };
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (!isRecord(value)) return JSON.stringify(value) ?? "null";
  return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(",")}}`;
}

function payloadHash(value: unknown): string {
  return createHash("sha256").update(stableStringify(value), "utf8").digest("hex");
}

function isAppleWatchSource(source?: ConduitSource): boolean {
  const bundleId = source?.bundleId?.toLowerCase() ?? "";
  const productType = source?.productType?.toLowerCase() ?? "";
  return bundleId.startsWith("com.apple.") && productType.startsWith("watch");
}

function mapActivityType(activityType: string): FitnessActivityType {
  const normalized = activityType.toLowerCase().replace(/[^a-z]/g, "");
  if (normalized === "running") return "running";
  if (normalized === "walking" || normalized === "walk") return "walking";
  if (normalized.includes("strength") || normalized.includes("weightlifting")) return "weight_lifting";
  return "sports";
}

function displayActivityName(activityType: string, mapped: FitnessActivityType): string {
  if (mapped === "running") return "Apple Watch Run";
  if (mapped === "walking") return "Apple Watch Walk";
  if (mapped === "weight_lifting") return "Apple Watch Strength";
  const labels: Record<string, string> = {
    basketball: "Basketball",
    soccer: "Soccer",
    football: "Football",
    tennis: "Tennis",
    swimming: "Swimming",
    cycling: "Cycling",
    volleyball: "Volleyball",
    badminton: "Badminton",
    hiking: "Hiking",
    yoga: "Yoga",
    dance: "Dance",
    boxing: "Boxing",
    martialarts: "Martial Arts",
  };
  return labels[activityType.toLowerCase().replace(/[^a-z]/g, "")] ?? "Apple Watch Workout";
}

function localDateFor(date: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "00";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function sleepDateFor(end: Date, timezone: string): string {
  return localDateFor(end, timezone);
}

function userZone(profileData: DocumentData | undefined): string {
  const timezone = profileData?.timezone;
  if (typeof timezone === "string" && timezone.length <= 100) {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: timezone });
      return timezone;
    } catch { /* use UTC */ }
  }
  return "UTC";
}

function timestampFrom(value: unknown): Timestamp | null {
  return value instanceof Timestamp ? value : null;
}

function sessionRef(uid: string, id: string) {
  return getAdminDb().collection("users").doc(uid).collection("sessions").doc(id);
}

function heartRateCollection(uid: string) {
  return getAdminDb().collection("users").doc(uid).collection("fitnessHeartRateSamples");
}

function stepCollection(uid: string) {
  return getAdminDb().collection("users").doc(uid).collection("fitnessStepSamples");
}

function activeEnergyCollection(uid: string) {
  return getAdminDb().collection("users").doc(uid).collection("fitnessActiveEnergySamples");
}

function basalEnergyCollection(uid: string) {
  return getAdminDb().collection("users").doc(uid).collection("fitnessBasalEnergySamples");
}

function sleepCollection(uid: string) {
  return getAdminDb().collection("users").doc(uid).collection("fitnessSleepSamples");
}

function restingHeartRateCollection(uid: string) {
  return getAdminDb().collection("users").doc(uid).collection("fitnessRestingHeartRateSamples");
}

function healthMetricRef(uid: string, localDate: string) {
  return getAdminDb().collection("users").doc(uid).collection("fitnessHealthMetrics").doc(localDate);
}

function tombstoneRef(uid: string, type: string, uuid: string) {
  const typeKey = type === WORKOUT_TYPE
    ? "workout"
    : type === STEP_COUNT_TYPE
      ? "steps"
      : type === ACTIVE_ENERGY_TYPE
        ? "active-energy"
        : type === BASAL_ENERGY_TYPE
          ? "basal-energy"
          : type === SLEEP_ANALYSIS_TYPE
            ? "sleep"
      : type === RESTING_HEART_RATE_TYPE
        ? "resting-heart-rate"
        : "heart-rate";
  return getAdminDb().collection("users").doc(uid).collection("fitnessHealthTombstones").doc(`${typeKey}-${uuid.toLowerCase()}`);
}

function appleDeviceKind(source?: ConduitSource): "watch" | "iphone" | null {
  if (!source?.bundleId?.toLowerCase().startsWith("com.apple.")) return null;
  const productType = source.productType?.toLowerCase() ?? "";
  if (productType.startsWith("watch")) return "watch";
  if (productType.startsWith("iphone")) return "iphone";
  return null;
}

function isRecentEnough(startDate: Date, connectedAt: Timestamp | undefined): boolean {
  return !connectedAt || startDate.getTime() >= connectedAt.toMillis();
}

type ManualCandidate = { id: string; startDeltaMinutes: number; durationDeltaMinutes: number };

async function findManualMatch(
  uid: string,
  activityType: FitnessActivityType,
  startAt: Date,
  endAt: Date,
  durationSeconds: number,
): Promise<{ linkedId?: string; status: "linked" | "needs_review" | "unlinked"; candidates?: string[] }> {
  const db = getAdminDb();
  const snapshot = await db.collection("users").doc(uid).collection("sessions")
    .where("date", ">=", Timestamp.fromDate(new Date(startAt.getTime() - 60 * 60_000)))
    .where("date", "<=", Timestamp.fromDate(new Date(endAt.getTime() + 60 * 60_000)))
    .limit(100)
    .get();

  const candidates: ManualCandidate[] = snapshot.docs.flatMap((document) => {
    const data = document.data();
    const dataType = data.activityType ?? "weight_lifting";
    const status = data.status;
    if (data.source === "apple_health" || dataType !== activityType) return [];
    if (status !== undefined && status !== "completed" && status !== "in_progress") return [];
    if (typeof data.linkedHealthKitWorkoutUUID === "string") return [];
    const start = timestampFrom(data.startedAt) ?? timestampFrom(data.date);
    if (!start) return [];
    const duration = typeof data.durationSeconds === "number"
      ? data.durationSeconds
      : typeof data.durationMin === "number" ? data.durationMin * 60 : undefined;
    return [{
      id: document.id,
      startDeltaMinutes: Math.abs(start.toMillis() - startAt.getTime()) / 60_000,
      durationDeltaMinutes: duration === undefined ? 0 : Math.abs(duration - durationSeconds) / 60,
    }];
  });

  const exact = candidates.filter((candidate) =>
    candidate.startDeltaMinutes <= EXACT_START_DELTA_MINUTES
    && candidate.durationDeltaMinutes <= EXACT_DURATION_DELTA_MINUTES,
  );
  if (exact.length === 1) return { linkedId: exact[0].id, status: "linked" };

  const uncertain = candidates.filter((candidate) =>
    candidate.startDeltaMinutes <= 30 && candidate.durationDeltaMinutes <= 15,
  ).map((candidate) => candidate.id).slice(0, 20);
  if (uncertain.length) return { status: "needs_review", candidates: uncertain };
  return { status: "unlinked" };
}

async function importWorkout(
  uid: string,
  sample: ConduitSample,
  timezone: string,
): Promise<"accepted" | "deduped" | "ignored"> {
  const workout = sample.workout!;
  const uuid = sample.uuid.toLowerCase();
  if (!UUID_RE.test(uuid)) throw new ConduitPayloadError("Invalid workout UUID.");
  if (!sample.source?.bundleId || !sample.source.productType) {
    throw new ConduitSourceVerificationError();
  }
  if (!isAppleWatchSource(sample.source)) return "ignored";

  const startAt = new Date(epochMilliseconds(sample.startUnixMs, "sample.startUnixMs"));
  const endAt = new Date(epochMilliseconds(sample.endUnixMs, "sample.endUnixMs"));
  if (endAt.getTime() < startAt.getTime()) throw new ConduitPayloadError("Workout end precedes its start.");

  const id = `health-${uuid}`;
  const reference = sessionRef(uid, id);
  const tombstone = tombstoneRef(uid, WORKOUT_TYPE, uuid);
  const [existingSnapshot, tombstoneSnapshot, profileSnapshot] = await Promise.all([
    reference.get(), tombstone.get(), getAdminDb().collection("users").doc(uid).collection("profile").doc("profile").get(),
  ]);
  if (tombstoneSnapshot.exists || existingSnapshot.data()?.healthKitStatus === "deleted") return "deduped";

  const existing = existingSnapshot.data() ?? {};
  const hash = payloadHash(sample);
  const samePayload = existing.healthKitPayloadHash === hash;

  const mappedType = mapActivityType(workout.activityType);
  const activityOverridden = existing.healthKitActivityOverride === true;
  const nameOverridden = existing.healthKitNameOverride === true || activityOverridden;
  const activityType = activityOverridden
    ? (existing.activityType as FitnessActivityType | undefined) ?? mappedType
    : mappedType;
  const name = nameOverridden && typeof existing.name === "string"
    ? existing.name
    : displayActivityName(workout.activityType, activityType);
  const sourceLocalDate = localDateFor(startAt, userZone(profileSnapshot.data()));
  const preserveDate = existing.healthKitDateOverride === true && typeof existing.localDate === "string";
  const localDate = preserveDate ? existing.localDate as string : sourceLocalDate;
  const durationMin = Math.max(0, Math.round(workout.durationSeconds / 60));
  const distanceKm = workout.totalDistanceM && workout.totalDistanceM > 0
    ? workout.totalDistanceM / 1000
    : undefined;
  const existingLinkStatus = existing.healthKitLinkStatus as string | undefined;
  let proposed: Awaited<ReturnType<typeof findManualMatch>> | undefined;
  if (!existing.linkedSessionId && existingLinkStatus !== "separate") {
    proposed = await findManualMatch(uid, activityType, startAt, endAt, workout.durationSeconds);
  }
  const linkedSessionId = typeof existing.linkedSessionId === "string"
    ? existing.linkedSessionId
    : proposed?.linkedId;
  const linkStatus = typeof existing.linkedSessionId === "string"
    ? "linked"
    : existingLinkStatus === "separate"
      ? "separate"
      : proposed?.status ?? existingLinkStatus ?? "unlinked";
  const sameCandidates = JSON.stringify(existing.healthKitLinkCandidates ?? []) === JSON.stringify(proposed?.candidates ?? []);
  if (samePayload && existing.activityType === activityType && existing.name === name && (!proposed || (
    proposed.status === existingLinkStatus
    && proposed.linkedId === existing.linkedSessionId
    && sameCandidates
  ))) return "deduped";
  const eventSplits = activityType === "running"
    ? (workout.events ?? []).filter((event) => event.type === "lap").flatMap((event, index) => {
      const start = epochMilliseconds(event.startUnixMs, "event.startUnixMs");
      const end = epochMilliseconds(event.endUnixMs, "event.endUnixMs");
      return end > start ? [{ index: index + 1, durationSeconds: (end - start) / 1000 }] : [];
    })
    : [];

  const fields: Record<string, unknown> = {
    localDate,
    originalLocalDate: existing.originalLocalDate ?? sourceLocalDate,
    date: Timestamp.fromDate(startAt),
    startedAt: Timestamp.fromDate(startAt),
    finishedAt: Timestamp.fromDate(endAt),
    name,
    source: "apple_health",
    healthKitWorkoutUUID: uuid,
    healthKitStatus: "available",
    healthKitPayloadHash: hash,
    healthKitSourceBundleIdentifier: sample.source?.bundleId ?? "",
    healthKitSourceName: sample.source?.name ?? "Apple Watch",
    healthKitSourceProductType: sample.source?.productType ?? "",
    healthKitActivityTypeRaw: workout.activityType,
    healthKitLinkStatus: linkStatus,
    healthKitActivityOverride: activityOverridden,
    healthKitNameOverride: nameOverridden,
    healthKitDateOverride: preserveDate,
    activityType,
    status: "completed",
    durationMin,
    durationSeconds: workout.durationSeconds,
    sets: existing.sets ?? [],
    createdAt: existing.createdAt ?? Timestamp.now(),
    updatedAt: FieldValue.serverTimestamp(),
    healthKitDeletedAt: FieldValue.delete(),
    healthKitLinkCandidates: proposed?.candidates?.length ? proposed.candidates : FieldValue.delete(),
    linkedSessionId: linkedSessionId ?? FieldValue.delete(),
    runSplits: eventSplits.length ? eventSplits : FieldValue.delete(),
    distanceKm: distanceKm ?? FieldValue.delete(),
    paceMinPerKm: activityType === "running" && distanceKm
      ? (workout.durationSeconds / 60) / distanceKm
      : FieldValue.delete(),
    caloriesBurned: workout.totalEnergyKcal ?? FieldValue.delete(),
    healthKitSummaryAverageHeartRateBpm: workout.avgHeartRateBpm === undefined ? FieldValue.delete() : Math.round(workout.avgHeartRateBpm),
    healthKitSummaryMinHeartRateBpm: workout.minHeartRateBpm === undefined ? FieldValue.delete() : Math.round(workout.minHeartRateBpm),
    healthKitSummaryMaxHeartRateBpm: workout.maxHeartRateBpm === undefined ? FieldValue.delete() : Math.round(workout.maxHeartRateBpm),
    averageHeartRateBpm: workout.avgHeartRateBpm === undefined ? FieldValue.delete() : Math.round(workout.avgHeartRateBpm),
    minHeartRateBpm: workout.minHeartRateBpm === undefined ? FieldValue.delete() : Math.round(workout.minHeartRateBpm),
    maxHeartRateBpm: workout.maxHeartRateBpm === undefined ? FieldValue.delete() : Math.round(workout.maxHeartRateBpm),
  };
  if (activityType === "sports") fields.sportName = nameOverridden ? existing.sportName ?? name : name;
  else fields.sportName = FieldValue.delete();

  const batch = getAdminDb().batch();
  batch.set(reference, fields, { merge: true });
  if (linkedSessionId) {
    batch.set(sessionRef(uid, linkedSessionId), {
      linkedHealthKitWorkoutUUID: uuid,
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
  }
  await batch.commit();
  return "accepted";
}

type ChangedInterval = { start: Date; end: Date };

type QuantityKind = typeof HEART_RATE_TYPE | typeof STEP_COUNT_TYPE | typeof RESTING_HEART_RATE_TYPE | typeof ACTIVE_ENERGY_TYPE | typeof BASAL_ENERGY_TYPE;
type ChangedQuantitySamples = { accepted: number; deduped: number; intervals: ChangedInterval[]; localDates: string[] };

function quantityCollection(uid: string, type: QuantityKind) {
  if (type === STEP_COUNT_TYPE) return stepCollection(uid);
  if (type === ACTIVE_ENERGY_TYPE) return activeEnergyCollection(uid);
  if (type === BASAL_ENERGY_TYPE) return basalEnergyCollection(uid);
  if (type === RESTING_HEART_RATE_TYPE) return restingHeartRateCollection(uid);
  return heartRateCollection(uid);
}

async function upsertQuantitySamples(
  uid: string,
  type: QuantityKind,
  samples: ConduitSample[],
  connectedAt: Timestamp | undefined,
  timezone: string,
): Promise<ChangedQuantitySamples> {
  const collection = quantityCollection(uid, type);
  const candidates = samples.flatMap((sample) => {
    if (!UUID_RE.test(sample.uuid)) return [];
    const sourceKind = appleDeviceKind(sample.source);
    const energySample = type === ACTIVE_ENERGY_TYPE || type === BASAL_ENERGY_TYPE;
    if (type === STEP_COUNT_TYPE || energySample ? !sourceKind : sourceKind !== "watch") return [];
    const rawValue = sample.quantity?.value;
    const value = type === STEP_COUNT_TYPE ? rawValue ?? 0 : rawValue;
    if (typeof value !== "number") return [];
    if (type === STEP_COUNT_TYPE && (value < 0 || value > 1_000_000)) return [];
    if (energySample && (value < 0 || value > 100_000)) return [];
    if (type !== STEP_COUNT_TYPE && !energySample && (value < 30 || value > 250)) return [];
    const start = new Date(epochMilliseconds(sample.startUnixMs, "sample.startUnixMs"));
    const end = new Date(epochMilliseconds(sample.endUnixMs, "sample.endUnixMs"));
    if (end < start || !isRecentEnough(start, connectedAt)) return [];
    return [{
      sample,
      value,
      sourceKind,
      start,
      end,
      localDate: localDateFor(start, timezone),
      id: sample.uuid.toLowerCase(),
      hash: payloadHash(sample),
    }];
  });

  let accepted = 0;
  let deduped = 0;
  const intervals: ChangedInterval[] = [];
  const localDates = new Set<string>();
  for (let offset = 0; offset < candidates.length; offset += 300) {
    const chunk = candidates.slice(offset, offset + 300);
    const references = chunk.map((row) => collection.doc(row.id));
    const tombstones = chunk.map((row) => tombstoneRef(uid, type, row.id));
    const [snapshots, tombstoneSnapshots] = await Promise.all([
      getAdminDb().getAll(...references),
      getAdminDb().getAll(...tombstones),
    ]);
    const writeBatch = getAdminDb().batch();
    let writes = 0;
    chunk.forEach((row, index) => {
      const existing = snapshots[index].data();
      if (tombstoneSnapshots[index].exists) {
        deduped += 1;
        return;
      }
      if (existing?.payloadHash === row.hash) {
        deduped += 1;
        const existingDate = typeof existing.localDate === "string" ? existing.localDate : row.localDate;
        localDates.add(existingDate);
        return;
      }
      const sourceFields = {
        sourceName: row.sample.source?.name ?? "",
        sourceBundleIdentifier: row.sample.source?.bundleId ?? "",
        sourceProductType: row.sample.source?.productType ?? "",
        sourceKind: row.sourceKind,
      };
      const fields: Record<string, unknown> = {
        uuid: row.id,
        localDate: row.localDate,
        startAt: Timestamp.fromDate(row.start),
        endAt: Timestamp.fromDate(row.end),
        unit: row.sample.quantity?.unit ?? "",
        payloadHash: row.hash,
        ...sourceFields,
        createdAt: existing?.createdAt ?? Timestamp.now(),
        updatedAt: FieldValue.serverTimestamp(),
      };
      if (type === STEP_COUNT_TYPE) fields.steps = row.value;
      else if (type === ACTIVE_ENERGY_TYPE) fields.activeEnergyKcal = row.value;
      else if (type === BASAL_ENERGY_TYPE) fields.basalEnergyKcal = row.value;
      else fields.bpm = row.value;
      writeBatch.set(references[index], fields, { merge: true });
      accepted += 1;
      writes += 1;
      localDates.add(row.localDate);
      if (type === HEART_RATE_TYPE) intervals.push({ start: row.start, end: row.end });
    });
    if (writes) await writeBatch.commit();
  }

  return { accepted, deduped, intervals, localDates: [...localDates] };
}

async function upsertSleepSamples(
  uid: string,
  samples: ConduitSample[],
  connectedAt: Timestamp | undefined,
  timezone: string,
): Promise<{ accepted: number; deduped: number; localDates: string[] }> {
  const collection = sleepCollection(uid);
  const candidates = samples.flatMap((sample) => {
    if (!isAppleWatchSource(sample.source) || !sample.category || !ASLEEP_STAGES.has(sample.category.valueName)) return [];
    const start = new Date(epochMilliseconds(sample.startUnixMs, "sample.startUnixMs"));
    const end = new Date(epochMilliseconds(sample.endUnixMs, "sample.endUnixMs"));
    if (!isRecentEnough(start, connectedAt)) return [];
    return [{
      id: sample.uuid.toLowerCase(),
      sample,
      start,
      end,
      localDate: sleepDateFor(end, timezone),
      hash: payloadHash(sample),
    }];
  });
  let accepted = 0;
  let deduped = 0;
  const localDates = new Set<string>();
  for (let offset = 0; offset < candidates.length; offset += 300) {
    const chunk = candidates.slice(offset, offset + 300);
    const references = chunk.map((row) => collection.doc(row.id));
    const tombstones = chunk.map((row) => tombstoneRef(uid, SLEEP_ANALYSIS_TYPE, row.id));
    const [snapshots, tombstoneSnapshots] = await Promise.all([
      getAdminDb().getAll(...references),
      getAdminDb().getAll(...tombstones),
    ]);
    const batch = getAdminDb().batch();
    let writes = 0;
    chunk.forEach((row, index) => {
      const existing = snapshots[index].data();
      if (tombstoneSnapshots[index].exists || existing?.payloadHash === row.hash) {
        deduped += 1;
        return;
      }
      batch.set(references[index], {
        uuid: row.id,
        localDate: row.localDate,
        startAt: Timestamp.fromDate(row.start),
        endAt: Timestamp.fromDate(row.end),
        stage: row.sample.category?.valueName ?? "",
        sourceName: row.sample.source?.name ?? "",
        sourceBundleIdentifier: row.sample.source?.bundleId ?? "",
        sourceProductType: row.sample.source?.productType ?? "",
        payloadHash: row.hash,
        createdAt: existing?.createdAt ?? Timestamp.now(),
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
      writes += 1;
      accepted += 1;
      localDates.add(row.localDate);
      if (typeof existing?.localDate === "string" && existing.localDate !== row.localDate) localDates.add(existing.localDate);
    });
    if (writes) await batch.commit();
  }
  return { accepted, deduped, localDates: [...localDates] };
}

function combinedDeviceSampleTotal(
  documents: Array<{ data: () => DocumentData }>,
  valueField: "steps" | "activeEnergyKcal" | "basalEnergyKcal",
): number {
  const samples = documents.flatMap((document) => {
    const data = document.data();
    const start = timestampFrom(data.startAt)?.toMillis();
    const end = timestampFrom(data.endAt)?.toMillis();
    const value = typeof data[valueField] === "number" ? data[valueField] as number : 0;
    const priority = data.sourceKind === "watch" ? 0 : data.sourceKind === "iphone" ? 1 : 2;
    if (start === undefined || end === undefined || end < start || priority > 1) return [];
    return [{
      start,
      end,
      value,
      priority,
      sourceKey: String(data.sourceBundleIdentifier ?? ""),
    }];
  });

  const intervals = samples.filter((sample) => sample.end > sample.start);
  const boundaries = [...new Set(intervals.flatMap((sample) => [sample.start, sample.end]))].sort((a, b) => a - b);
  let total = 0;
  for (let index = 0; index < boundaries.length - 1; index += 1) {
    const start = boundaries[index];
    const end = boundaries[index + 1];
    if (end <= start) continue;
    const active = intervals.filter((sample) => sample.start <= start && sample.end >= end);
    if (!active.length) continue;
    active.sort((a, b) =>
      a.priority - b.priority
      || a.sourceKey.localeCompare(b.sourceKey)
      || a.start - b.start,
    );
    const preferred = active[0];
    total += preferred.value * ((end - start) / (preferred.end - preferred.start));
  }

  const instants = new Map<number, typeof samples>();
  for (const sample of samples) {
    if (sample.end !== sample.start) continue;
    const matches = instants.get(sample.start) ?? [];
    matches.push(sample);
    instants.set(sample.start, matches);
  }
  for (const matches of instants.values()) {
    matches.sort((a, b) => a.priority - b.priority || a.sourceKey.localeCompare(b.sourceKey));
    total += matches[0]?.value ?? 0;
  }
  return Math.max(0, Math.round(total));
}

async function recomputeDailyHealthMetrics(uid: string, localDate: string) {
  const [stepSnapshots, activeEnergySnapshots, basalEnergySnapshots, sleepSnapshots, heartRateSnapshots, restingHeartRateSnapshots] = await Promise.all([
    stepCollection(uid).where("localDate", "==", localDate).limit(5_000).get(),
    activeEnergyCollection(uid).where("localDate", "==", localDate).limit(5_000).get(),
    basalEnergyCollection(uid).where("localDate", "==", localDate).limit(5_000).get(),
    sleepCollection(uid).where("localDate", "==", localDate).limit(5_000).get(),
    heartRateCollection(uid).where("localDate", "==", localDate).limit(10_000).get(),
    restingHeartRateCollection(uid).where("localDate", "==", localDate).limit(1_000).get(),
  ]);
  const heartValues = heartRateSnapshots.docs
    .map((document) => document.data().bpm)
    .filter((value): value is number => typeof value === "number" && value >= 30 && value <= 250);
  const restingSamples = restingHeartRateSnapshots.docs
    .map((document) => ({ data: document.data(), time: timestampFrom(document.data().startAt)?.toMillis() ?? 0 }))
    .filter(({ data }) => typeof data.bpm === "number" && data.bpm >= 30 && data.bpm <= 250)
    .sort((a, b) => b.time - a.time);
  const metricRef = healthMetricRef(uid, localDate);

  if (!stepSnapshots.size && !activeEnergySnapshots.size && !basalEnergySnapshots.size && !sleepSnapshots.size && !heartValues.length && !restingSamples.length) {
    await metricRef.delete().catch(() => undefined);
    return;
  }

  const activeEnergyKcal = activeEnergySnapshots.size
    ? combinedDeviceSampleTotal(activeEnergySnapshots.docs, "activeEnergyKcal")
    : undefined;
  const basalEnergyKcal = basalEnergySnapshots.size
    ? combinedDeviceSampleTotal(basalEnergySnapshots.docs, "basalEnergyKcal")
    : undefined;
  const watchSteps = stepSnapshots.docs.filter((document) => document.data().sourceKind === "watch");
  const watchActiveEnergy = activeEnergySnapshots.docs.filter((document) => document.data().sourceKind === "watch");
  const asleepIntervals = sleepSnapshots.docs.flatMap((document) => {
    const data = document.data();
    const start = timestampFrom(data.startAt)?.toMillis();
    const end = timestampFrom(data.endAt)?.toMillis();
    return ASLEEP_STAGES.has(data.stage) && start !== undefined && end !== undefined && end > start
      ? [{ start, end }] : [];
  }).sort((a, b) => a.start - b.start);
  let sleepMilliseconds = 0;
  let coveredUntil = 0;
  for (const interval of asleepIntervals) {
    sleepMilliseconds += Math.max(0, interval.end - Math.max(interval.start, coveredUntil));
    coveredUntil = Math.max(coveredUntil, interval.end);
  }

  await metricRef.set({
    localDate,
    source: "apple_health",
    steps: stepSnapshots.size ? combinedDeviceSampleTotal(stepSnapshots.docs, "steps") : FieldValue.delete(),
    watchSteps: watchSteps.length ? combinedDeviceSampleTotal(watchSteps, "steps") : FieldValue.delete(),
    stepSampleCount: stepSnapshots.size || FieldValue.delete(),
    stepSourcePolicy: stepSnapshots.size ? "watch_first_iphone_fallback" : FieldValue.delete(),
    activeEnergyKcal: activeEnergyKcal ?? FieldValue.delete(),
    watchActiveEnergyKcal: watchActiveEnergy.length ? combinedDeviceSampleTotal(watchActiveEnergy, "activeEnergyKcal") : FieldValue.delete(),
    basalEnergyKcal: basalEnergyKcal ?? FieldValue.delete(),
    caloriesOutKcal: activeEnergyKcal !== undefined && basalEnergyKcal !== undefined
      ? activeEnergyKcal + basalEnergyKcal
      : FieldValue.delete(),
    sleepMinutes: asleepIntervals.length ? Math.round(sleepMilliseconds / 60_000) : FieldValue.delete(),
    sleepSampleCount: asleepIntervals.length || FieldValue.delete(),
    activeEnergySampleCount: activeEnergySnapshots.size || FieldValue.delete(),
    basalEnergySampleCount: basalEnergySnapshots.size || FieldValue.delete(),
    activeEnergySourcePolicy: activeEnergySnapshots.size ? "watch_first_iphone_fallback" : FieldValue.delete(),
    basalEnergySourcePolicy: basalEnergySnapshots.size ? "watch_first_iphone_fallback" : FieldValue.delete(),
    averageHeartRateBpm: heartValues.length
      ? Math.round(heartValues.reduce((sum, value) => sum + value, 0) / heartValues.length)
      : FieldValue.delete(),
    heartRateSampleCount: heartValues.length || FieldValue.delete(),
    restingHeartRateBpm: restingSamples[0]?.data.bpm ?? FieldValue.delete(),
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
}

async function tombstoneWorkout(uid: string, uuid: string): Promise<boolean> {
  const normalized = uuid.toLowerCase();
  const reference = sessionRef(uid, `health-${normalized}`);
  const [sessionSnapshot, tombstoneSnapshot] = await Promise.all([
    reference.get(),
    tombstoneRef(uid, WORKOUT_TYPE, normalized).get(),
  ]);
  if (tombstoneSnapshot.exists) return false;

  const data = sessionSnapshot.data();
  const batch = getAdminDb().batch();
  batch.set(tombstoneRef(uid, WORKOUT_TYPE, normalized), {
    uuid: normalized,
    hkTypeId: WORKOUT_TYPE,
    deletedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  if (sessionSnapshot.exists) {
    batch.set(reference, {
      healthKitStatus: "deleted",
      healthKitDeletedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    const linkedSessionId = data?.linkedSessionId as string | undefined;
    if (linkedSessionId) {
      const manualRef = sessionRef(uid, linkedSessionId);
      const manualSnapshot = await manualRef.get();
      if (manualSnapshot.data()?.linkedHealthKitWorkoutUUID === normalized) {
        batch.set(manualRef, {
          linkedHealthKitWorkoutUUID: FieldValue.delete(),
          updatedAt: FieldValue.serverTimestamp(),
        }, { merge: true });
      }
    }
  }
  await batch.commit();
  return true;
}

async function deleteQuantitySample(
  uid: string,
  type: QuantityKind | typeof SLEEP_ANALYSIS_TYPE,
  uuid: string,
  timezone: string,
): Promise<{ deleted: boolean; interval: ChangedInterval | null; localDate: string | null }> {
  const normalized = uuid.toLowerCase();
  const reference = (type === SLEEP_ANALYSIS_TYPE ? sleepCollection(uid) : quantityCollection(uid, type)).doc(normalized);
  const tombstone = tombstoneRef(uid, type, normalized);
  const [sampleSnapshot, tombstoneSnapshot] = await Promise.all([reference.get(), tombstone.get()]);
  if (tombstoneSnapshot.exists) return { deleted: false, interval: null, localDate: null };
  const data = sampleSnapshot.data();
  const start = timestampFrom(data?.startAt)?.toDate();
  const end = timestampFrom(data?.endAt)?.toDate();
  const batch = getAdminDb().batch();
  batch.set(tombstone, {
    uuid: normalized,
    hkTypeId: type,
    deletedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  if (sampleSnapshot.exists) batch.delete(reference);
  await batch.commit();
  const interval = type === HEART_RATE_TYPE && start && end ? { start, end } : null;
  const localDate = typeof data?.localDate === "string"
    ? data.localDate
    : start ? type === SLEEP_ANALYSIS_TYPE ? sleepDateFor(end ?? start, timezone) : localDateFor(start, timezone) : null;
  return { deleted: true, interval, localDate };
}

function dataStart(data: DocumentData): Date | null {
  const start = timestampFrom(data.startedAt) ?? timestampFrom(data.date);
  return start?.toDate() ?? null;
}

function dataEnd(data: DocumentData, start: Date): Date {
  const end = timestampFrom(data.finishedAt)?.toDate();
  if (end) return end;
  const duration = typeof data.durationSeconds === "number"
    ? data.durationSeconds
    : typeof data.durationMin === "number" ? data.durationMin * 60 : 0;
  return new Date(start.getTime() + duration * 1000);
}

async function recomputeSessionHeartRate(uid: string, session: QueryDocumentSnapshot<DocumentData>) {
  const data = session.data();
  const start = dataStart(data);
  if (!start || data.healthKitStatus === "deleted") return;
  const end = dataEnd(data, start);
  const snapshots = await heartRateCollection(uid)
    .where("startAt", ">=", Timestamp.fromDate(start))
    .where("startAt", "<=", Timestamp.fromDate(end))
    .limit(2_000)
    .get();
  const values = snapshots.docs
    .map((document) => document.data().bpm)
    .filter((value): value is number => typeof value === "number" && value >= 30 && value <= 250);
  const patch: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp() };
  if (typeof data.healthKitSummaryAverageHeartRateBpm !== "number") {
    patch.averageHeartRateBpm = values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : FieldValue.delete();
  }
  if (typeof data.healthKitSummaryMinHeartRateBpm !== "number") {
    patch.minHeartRateBpm = values.length ? Math.min(...values) : FieldValue.delete();
  }
  if (typeof data.healthKitSummaryMaxHeartRateBpm !== "number") {
    patch.maxHeartRateBpm = values.length ? Math.max(...values) : FieldValue.delete();
  }
  await session.ref.set(patch, { merge: true });
}

async function refreshSessionsForHeartRateIntervals(uid: string, intervals: ChangedInterval[]) {
  if (!intervals.length) return;
  const db = getAdminDb();
  const lower = Math.min(...intervals.map(({ start }) => start.getTime())) - 24 * 60 * 60_000;
  const upper = Math.max(...intervals.map(({ end }) => end.getTime())) + 24 * 60 * 60_000;
  const sessions = await db.collection("users").doc(uid).collection("sessions")
    .where("date", ">=", Timestamp.fromMillis(lower))
    .where("date", "<=", Timestamp.fromMillis(upper))
    .limit(300)
    .get();
  const affected = sessions.docs.filter((session) => {
    const data = session.data();
    if (data.source !== "apple_health") return false;
    const start = dataStart(data);
    if (!start) return false;
    const end = dataEnd(data, start);
    return intervals.some((interval) => interval.start <= end && interval.end >= start);
  });
  for (const session of affected) await recomputeSessionHeartRate(uid, session);
}

export async function ingestConduitEnvelope(
  uid: string,
  envelope: ConduitEnvelope,
): Promise<ConduitIngestResult> {
  const db = getAdminDb();
  const integrationRef = db.collection("users").doc(uid).collection("fitnessIntegrations").doc("conduit");
  const [integrationSnapshot, profileSnapshot] = await Promise.all([
    integrationRef.get(),
    db.collection("users").doc(uid).collection("profile").doc("profile").get(),
  ]);
  const integrationData = integrationSnapshot.data() ?? {};
  const connectedAt = timestampFrom(integrationData.connectedAt) ?? undefined;
  const timezone = userZone(profileSnapshot.data());
  const result: ConduitIngestResult = { accepted: 0, deduped: 0, deleted: 0, skippedWorkoutSources: [] };
  const changedHeartRateIntervals: ChangedInterval[] = [];
  const changedHealthMetricDates = new Set<string>();
  const receivedAt = Timestamp.now();

  // A Health edit arrives as an old-UUID tombstone and a replacement sample.
  // Apply tombstones first so the replacement can reconnect to the same
  // Compass session during this delivery.
  for (const batch of envelope.batches) {
    if (batch.hkTypeId === WORKOUT_TYPE) {
      for (const uuid of batch.deletedUuids) {
        if (await tombstoneWorkout(uid, uuid)) result.deleted += 1;
      }
    }
    if (
      batch.hkTypeId === HEART_RATE_TYPE
      || batch.hkTypeId === STEP_COUNT_TYPE
      || batch.hkTypeId === ACTIVE_ENERGY_TYPE
      || batch.hkTypeId === BASAL_ENERGY_TYPE
      || batch.hkTypeId === SLEEP_ANALYSIS_TYPE
      || batch.hkTypeId === RESTING_HEART_RATE_TYPE
    ) {
      for (const uuid of batch.deletedUuids) {
        const deleted = await deleteQuantitySample(uid, batch.hkTypeId, uuid, timezone);
        if (deleted.deleted) result.deleted += 1;
        if (deleted.interval) changedHeartRateIntervals.push(deleted.interval);
        if (deleted.localDate) changedHealthMetricDates.add(deleted.localDate);
      }
    }
  }

  // Import workout summaries first so independently batched heart-rate
  // samples can be constrained to their matching Watch workout windows.
  for (const batch of envelope.batches.filter((item) => item.hkTypeId === WORKOUT_TYPE)) {
    for (const sample of batch.samples) {
      if (!isRecentEnough(new Date(epochMilliseconds(sample.startUnixMs, "sample.startUnixMs")), connectedAt)) {
        result.deduped += 1;
        continue;
      }
      const outcome = await importWorkout(uid, sample, timezone);
      if (outcome === "accepted") {
        result.accepted += 1;
        changedHeartRateIntervals.push({
          start: new Date(epochMilliseconds(sample.startUnixMs, "sample.startUnixMs")),
          end: new Date(epochMilliseconds(sample.endUnixMs, "sample.endUnixMs")),
        });
      } else if (outcome === "deduped") {
        result.deduped += 1;
      } else if (outcome === "ignored") {
        result.skippedWorkoutSources.push({
          name: sample.source?.name ?? "",
          bundleId: sample.source?.bundleId ?? "",
          productType: sample.source?.productType ?? "",
        });
      }
    }
  }
  const quantityTypes: QuantityKind[] = [STEP_COUNT_TYPE, HEART_RATE_TYPE, RESTING_HEART_RATE_TYPE, ACTIVE_ENERGY_TYPE, BASAL_ENERGY_TYPE];
  for (const type of quantityTypes) {
    for (const batch of envelope.batches.filter((item) => item.hkTypeId === type)) {
      const imported = await upsertQuantitySamples(uid, type, batch.samples, connectedAt, timezone);
      result.accepted += imported.accepted;
      result.deduped += imported.deduped;
      changedHeartRateIntervals.push(...imported.intervals);
      imported.localDates.forEach((date) => changedHealthMetricDates.add(date));
    }
  }
  for (const batch of envelope.batches.filter((item) => item.hkTypeId === SLEEP_ANALYSIS_TYPE)) {
    const imported = await upsertSleepSamples(uid, batch.samples, connectedAt, timezone);
    result.accepted += imported.accepted;
    result.deduped += imported.deduped;
    imported.localDates.forEach((date) => changedHealthMetricDates.add(date));
  }

  await refreshSessionsForHeartRateIntervals(uid, changedHeartRateIntervals);
  for (const localDate of changedHealthMetricDates) {
    await recomputeDailyHealthMetrics(uid, localDate);
  }
  await integrationRef.set({
    provider: "conduit_health_sync",
    status: "connected",
    lastReceivedAt: receivedAt,
    ...(envelope.batchId.startsWith("test-") ? { lastTestConnectionAt: receivedAt } : {}),
    ...(result.accepted > 0 ? { lastImportedAt: receivedAt } : {}),
    lastAcceptedCount: result.accepted,
    lastDedupedCount: result.deduped,
    lastDeletedCount: result.deleted,
    lastSkippedWorkoutSources: Array.from(
      new Map(result.skippedWorkoutSources.map((source) => [
        source.bundleId + "|" + source.productType,
        source,
      ])).values(),
    ).slice(0, 5),
    lastSyncError: FieldValue.delete(),
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  return result;
}

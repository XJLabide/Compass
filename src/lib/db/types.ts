import type { Timestamp } from "firebase/firestore";
import type { NutritionTargetProfile } from "@/lib/nutrition/targets";

/**
 * Canonical Firestore schema for Compass.
 *
 * Conventions (do not break):
 *   - Stored units are canonical: weight in **kg**, water in **ml**, protein in **g**.
 *     Display layers convert to imperial when `Profile.unitSystem === "imperial"`.
 *   - `localDate` is a `YYYY-MM-DD` string computed client-side in the user's IANA
 *     timezone, stored alongside server `Timestamp`s on `daily` and `sessions`
 *     docs. This is the anchor for the "today" rollover and ordering.
 *   - All collections are scoped under `users/{uid}/...`.
 *   - Document IDs are documented per collection (see `paths.ts`).
 */

// ---------------------------------------------------------------------------
// Shared primitives
// ---------------------------------------------------------------------------

/** ISO `YYYY-MM-DD` in the user's IANA timezone (client-computed). */
export type LocalDate = string;

/** IANA timezone identifier, e.g. `"America/New_York"`. */
export type Timezone = string;

export type UnitSystem = "imperial" | "metric";

export type ExerciseCategory =
  | "compound"
  | "isolation"
  | "accessory"
  | "cardio"
  | "other";

export type MuscleGroup =
  | "chest"
  | "back"
  | "shoulders"
  | "biceps"
  | "triceps"
  | "quads"
  | "hamstrings"
  | "glutes"
  | "calves"
  | "core"
  | "forearms"
  | "other";

export type GoalLifeArea =
  | "fitness"
  | "nutrition"
  | "habits"
  | "money"
  | "personal";

export type GoalState = "active" | "later" | "completed";

export type GoalStatus =
  | "on_track"
  | "ahead"
  | "behind"
  | "off_track"
  | "needs_data"
  | "blocked"
  | "done";

export type GoalMetricSource =
  | "manual"
  | "bodyweight"
  | "workouts_per_week"
  | "calories_avg"
  | "protein_avg"
  | "steps_avg"
  | "sleep_avg"
  | "routine_completion"
  | "budget_spend";

export type GoalMetricDirection = "at_least" | "at_most" | "reach";

export interface GoalMetric {
  id: string;
  label: string;
  source: GoalMetricSource;
  direction: GoalMetricDirection;
  target: number;
  unit?: string;
}

export interface GoalMilestone {
  id: string;
  title: string;
  done: boolean;
  dueDate?: LocalDate;
}

export interface GoalDoc {
  title: string;
  area: GoalLifeArea;
  state: GoalState;
  status: GoalStatus;
  priorityRank: number;
  deadlineLocalDate?: LocalDate;
  primaryMetric?: GoalMetric;
  supportingMetrics: GoalMetric[];
  milestones: GoalMilestone[];
  note?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

// ---------------------------------------------------------------------------
// users/{uid}/calendarItems/{itemId}
// ---------------------------------------------------------------------------

export type CalendarItemType = "class" | "event";

export type CalendarItemRecurrence = "none" | "weekly";

interface BaseCalendarItemDoc {
  type: CalendarItemType;
  title: string;
  location?: string;
  active: boolean;
  externalSource?: "google_calendar";
  externalCalendarId?: string;
  externalEventId?: string;
  externalInstanceId?: string;
  externalUrl?: string;
  externalUpdatedAt?: string;
  externalSyncedAt?: Timestamp;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface CalendarClassItemDoc extends BaseCalendarItemDoc {
  type: "class";
  /** 0 = Sunday ... 6 = Saturday. */
  weekdays: number[];
  startTime: string;
  endTime: string;
  startDate?: LocalDate;
  endDate?: LocalDate;
}

export interface CalendarEventItemDoc extends BaseCalendarItemDoc {
  type: "event";
  date?: LocalDate;
  /** 0 = Sunday ... 6 = Saturday. Used when recurrence === "weekly". */
  weekdays?: number[];
  recurrence: CalendarItemRecurrence;
  startTime?: string;
  endTime?: string;
}

export type CalendarItemDoc = CalendarClassItemDoc | CalendarEventItemDoc;

// ---------------------------------------------------------------------------
// users/{uid}/integrations/{provider}
// ---------------------------------------------------------------------------

export interface GoogleCalendarIntegrationDoc {
  provider: "google_calendar";
  status: "connected" | "disconnected" | "error";
  accountEmail?: string;
  accountName?: string;
  selectedCalendarIds: string[];
  syncWindowPastDays: number;
  syncWindowFutureDays: number;
  lastSyncAt?: Timestamp;
  lastSyncError?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

// ---------------------------------------------------------------------------
export interface FavoriteFood {
  id: string;
  name: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface LoggedMealItem {
  id: string;
  name: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  category: "breakfast" | "lunch" | "dinner" | "snack";
  createdAt: Timestamp;
}

// ---------------------------------------------------------------------------
// users/{uid}/profile  (single doc, id = "profile")
// ---------------------------------------------------------------------------

export interface Profile {
  displayName: string;
  /** Display preference only. Stored numbers are always canonical (kg/ml/g). */
  unitSystem: UnitSystem;
  /** Daily protein target in grams. */
  proteinTargetG: number;
  /** Weekly bodyweight gain target in **pounds**. Stored as-entered for v1. */
  weeklyGainLb: number;
  /** IANA timezone, e.g. `"America/New_York"`. Anchors localDate computation. */
  timezone: Timezone;
  /** ISO 4217 currency code for the money tracker. Defaults to "USD". */
  currency?: string;
  /** Monthly budget caps per category (key is the category string), in minor units of `currency`. */
  budgets?: Record<string, number>;
  /** Optional weekly Fitness targets; omitted categories have no goal. */
  fitnessGoals?: {
    strengthSessions?: number;
    runningKm?: number;
    sportsMinutes?: number;
  };
  /** User-customizable time-block definitions for grouping routines. Seeded with defaults. */
  routineTimeBlocks?: RoutineTimeBlock[];
  /** User-defined expense categories that extend the seeded list. Lowercase, ≤ 32 chars each. */
  customCategories?: string[];
  /** True once the user has completed the onboarding wizard. */
  onboarded?: boolean;
  /** True once the user has hidden the setup checklist on Home. */
  setupHidden?: boolean;
  /** True once the required nutrition target setup has been completed. */
  nutritionSetupComplete?: boolean;
  /** Profile inputs and method used to derive the current nutrition targets. */
  nutritionTargetProfile?: NutritionTargetProfile;
  /** True when the user has opted in to daily reminder notifications. */
  notificationsEnabled?: boolean;
  /** "HH:MM" 24-hour local time for the daily check-in nudge. Defaults to "21:00". */
  reminderTime?: string;
  /** "HH:MM" 24-hour local wake time. Decides Today's time of day. Default "07:00". */
  wakeTime?: string;
  /** "HH:MM" 24-hour local bedtime. Decides Today's time of day. Default "23:00". */
  bedTime?: string;
  /** User-controlled active tracking day. Lets late-night logs stay attached until the user ends the day. */
  activeDayDate?: LocalDate;
  calorieTargetKcal?: number;
  carbTargetG?: number;
  fatTargetG?: number;
  favoriteFoods?: FavoriteFood[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

// ---------------------------------------------------------------------------
// users/{uid}/program/active  (single doc, id = "active")
// ---------------------------------------------------------------------------

export interface PlannedExercise {
  exerciseId: string;
  /** Denormalized exercise name at the time of planning. */
  name: string;
  targetSets: number;
  repRangeLow: number;
  repRangeHigh: number;
  /** 0-based display order within the session. */
  order: number;
  /**
   * Optional per-exercise free-form note. Surfaced on the logger card so the
   * lifter sees session-specific cues (e.g. "tempo 3-1-1", "drop set on last").
   * Max 500 chars (enforced at the edit input layer; not at rules-level since
   * sessionValid permits any plannedExercises list shape).
   */
  notes?: string;
}

export interface ProgramSession {
  /** Stable id within the program (e.g. `"upper-a"`). */
  id: string;
  /** Display name, e.g. `"Upper A"`. */
  name: string;
  exercises: PlannedExercise[];
}

export interface ProgramDoc {
  /** Program template name, e.g. `"Upper/Lower"`. */
  name: string;
  sessions: ProgramSession[];
  /**
   * Optional custom day-of-week schedule. Keys are stringified DOW indices
   * ("0"=Sun..."6"=Sat). Values are a session.id from `sessions[]` OR `null`
   * for an explicit rest day. When absent, the default mapping is used
   * (see scheduling.ts).
   */
  schedule?: Record<string, string | null>;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

// ---------------------------------------------------------------------------
// users/{uid}/exercises/{exerciseId}
// ---------------------------------------------------------------------------

export interface Exercise {
  name: string;
  primaryMuscle: MuscleGroup;
  category: ExerciseCategory;
  /** True for app-seeded exercises; false for user-added. */
  seeded?: boolean;
  /** Animated GIF URL from ExerciseDB or similar source. */
  gifUrl?: string;
  /** Step-by-step instructions (numbered or unordered). */
  instructions?: string[];
  /** Equipment names ("barbell", "dumbbell", "cable", etc). */
  equipments?: string[];
  /** Secondary muscles worked. */
  secondaryMuscles?: string[];
  /** Alternative names for dedup ("Bench Press", "Flat Bench", "BB Bench"). */
  aliases?: string[];
  /** Soft-delete flag. Archived exercises hide from pickers but still
   *  resolve for already-logged sets and PR history. */
  archived?: boolean;
  /** Where this exercise definition came from. */
  source?: "master" | "api" | "custom";
  /** ExerciseDB exerciseId when source === "api". */
  apiId?: string;
  createdAt: Timestamp;
}

// ---------------------------------------------------------------------------
// users/{uid}/sessions/{sessionId}
// ---------------------------------------------------------------------------

export interface LoggedSet {
  /** Stable client identity for offline reconciliation. Legacy sets may omit it. */
  clientId?: string;
  exerciseId: string;
  /** Canonical weight in **kg**. */
  weightKg: number;
  reps: number;
  /** RPE 1..10, optional. */
  rpe?: number;
  /** Flagged at write time when this set sets a new PR for the exercise. */
  isPR?: boolean;
  /** 0-based order across the whole session (or per-exercise; consumer decides). */
  order: number;
  /**
   * True for "anchor" sets we write to surface a quick-added exercise as its
   * own card before any real set is logged. Pruned at finish time. Without
   * this flag we'd have to infer placeholders from weight=0 && reps=0, which
   * accidentally swallows legitimate 0×0 logs (e.g. assisted bodyweight).
   */
  placeholder?: boolean;
}

/** Session lifecycle. `in_progress` is the live-logger state; `completed` is finalized;
 *  `discarded` is a user-abandoned in-progress session (kept for audit, hidden from feeds). */
export type SessionStatus = "in_progress" | "completed" | "discarded";

export type FitnessActivityType = "weight_lifting" | "running" | "walking" | "sports";
export type RunType = "easy" | "tempo" | "intervals" | "long_run" | "general";
export type MatchOutcome = "win" | "loss" | "draw" | "none";

export interface RunSplit {
  index: number;
  durationSeconds: number;
}

export interface SessionDoc {
  /** Client-computed `YYYY-MM-DD` in user tz. */
  localDate: LocalDate;
  /** Initial date the session was assigned to; remains immutable after correction. */
  originalLocalDate?: LocalDate;
  /** HealthKit workout identity for future imports; the Compass session remains a separate record. */
  healthKitWorkoutUUID?: string;
  /** Source provenance for future imported workouts. */
  source?: "compass" | "apple_health";
  /** Links a distinct HealthKit record to its corresponding Compass session. */
  linkedSessionId?: string;
  linkedHealthKitWorkoutUUID?: string;
  healthKitStatus?: "available" | "deleted";
  healthKitDeletedAt?: Timestamp;
  healthKitActivityOverride?: boolean;
  healthKitNameOverride?: boolean;
  healthKitDateOverride?: boolean;
  healthKitSourceBundleIdentifier?: string;
  healthKitSourceName?: string;
  healthKitSourceProductType?: string;
  healthKitActivityTypeRaw?: string;
  healthKitLinkStatus?: "unlinked" | "needs_review" | "linked" | "separate";
  healthKitLinkCandidates?: string[];
  /** Hash of the latest Conduit sample body for idempotent imports. */
  healthKitPayloadHash?: string;
  /** HealthKit-provided heart-rate summaries, retained separately from sample-derived values. */
  healthKitSummaryAverageHeartRateBpm?: number;
  healthKitSummaryMinHeartRateBpm?: number;
  healthKitSummaryMaxHeartRateBpm?: number;
  /** Server timestamp the session was recorded. */
  date: Timestamp;
  /** Id from `ProgramDoc.sessions[].id` if logged from a template. */
  programSessionId?: string;
  /** Display name, e.g. `"Upper A"`, `"Morning Run"`, or `"Basketball Game"`. */
  name: string;
  /** Activity type classification. Defaults to "weight_lifting" for backward compatibility. */
  activityType?: FitnessActivityType;
  /** Lifecycle state. Optional for backward compat with seeded/legacy docs. */
  status?: SessionStatus;
  /** Server timestamp when the user tapped "Start session". */
  startedAt?: Timestamp;
  /** Server timestamp when the user finished the session. */
  finishedAt?: Timestamp;
  /** Legacy timestamp from sessions auto-finalized before explicit recovery. */
  autoFinalizedAt?: Timestamp;
  durationMin?: number;
  /** Exact duration supplied by the Watch, when available. */
  durationSeconds?: number;
  notes?: string;
  sets: LoggedSet[];
  /**
   * Per-session snapshot of planned exercises. Populated at session start from
   * the program template. Editing here (swap/add/remove/reorder/sets-reps) does
   * NOT affect the program template; it's a session-local override. The logger
   * reads this when present, otherwise falls back to the program template.
   */
  plannedExercises?: PlannedExercise[];
  /** Optional running distance in kilometers. */
  distanceKm?: number;
  /** Calculated running pace in minutes per kilometer. */
  paceMinPerKm?: number;
  /** Watch lap events for a run, when provided by HealthKit. */
  runSplits?: RunSplit[];
  /** Run category preset type. */
  runType?: RunType;
  /** Sport category name (e.g. "Basketball", "Soccer", "Tennis", "Swimming"). */
  sportName?: string;
  /** Game mode classification. */
  gameType?: "casual" | "match";
  /** Match outcome for competitive sports games. */
  matchOutcome?: MatchOutcome;
  /** Score or result text (e.g. "21-18", "3-1"). */
  score?: string;
  /** Name of opponent or rival team. */
  opponent?: string;
  /** Perceived workout intensity. */
  intensity?: "low" | "moderate" | "high";
  /** Estimated calories burned during the session. */
  caloriesBurned?: number;
  /** Optional heart-rate summaries, entered manually or supplied by a future import. */
  averageHeartRateBpm?: number;
  minHeartRateBpm?: number;
  maxHeartRateBpm?: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

/** Private Apple Health context aggregated for one local calendar day. */
export interface FitnessHealthMetricsDoc {
  localDate: LocalDate;
  source: "apple_health";
  steps?: number;
  /** Apple Watch steps only; daily steps may also use iPhone fallback. */
  watchSteps?: number;
  /** Daily Active Energy Burned from Apple Health, in kcal. */
  activeEnergyKcal?: number;
  /** Apple Watch active energy (Move calories), in kcal. */
  watchActiveEnergyKcal?: number;
  /** Daily Basal (resting) Energy Burned from Apple Health, in kcal. */
  basalEnergyKcal?: number;
  /** Daily energy expenditure: active energy plus basal/resting energy, in kcal. */
  caloriesOutKcal?: number;
  /** Duration of Apple Watch asleep stages assigned to this wake date. */
  sleepMinutes?: number;
  sleepSampleCount?: number;
  /** Average of Apple Watch heart-rate readings received on this date. */
  averageHeartRateBpm?: number;
  /** Latest Apple Watch resting-heart-rate reading received on this date. */
  restingHeartRateBpm?: number;
  stepSampleCount?: number;
  activeEnergySampleCount?: number;
  basalEnergySampleCount?: number;
  heartRateSampleCount?: number;
  stepSourcePolicy?: "watch_first_iphone_fallback";
  activeEnergySourcePolicy?: "watch_first_iphone_fallback";
  basalEnergySourcePolicy?: "watch_first_iphone_fallback";
  updatedAt: Timestamp;
}

// ---------------------------------------------------------------------------
// users/{uid}/daily/{YYYY-MM-DD}
// ---------------------------------------------------------------------------

export type PriorityOutcome =
  | "done"
  | "partly_done"
  | "not_done"
  | "not_relevant";

/** One of up to three outcomes chosen as most important for a day. */
export interface DailyPriority {
  id: string;
  title: string;
  /** Todo this priority was picked from. Checking the priority completes it. */
  todoId?: string;
  /** Goal this priority moves forward. */
  goalId?: string;
  /** The goal's milestone this stands for. Checking the priority ticks it. */
  milestoneId?: string;
  /** Day this priority was carried over from. */
  carriedFrom?: LocalDate;
  /** Set by checking the priority or in the day review. */
  outcome?: PriorityOutcome;
}

export interface DailyDoc {
  /** Mirrors the doc id (`YYYY-MM-DD`) for query convenience. */
  localDate: LocalDate;
  /** Canonical bodyweight in **kg**. */
  bodyweightKg?: number;
  sleepHours?: number;
  /** 1..5 subjective rating. */
  sleepQuality?: number;
  calories?: number;
  /** Canonical protein intake in **grams**. */
  proteinG?: number;
  /** Canonical water intake in **milliliters**. */
  waterMl?: number;
  steps?: number;
  /** 1..5 subjective rating. */
  mood?: number;
  note?: string;
  /** Free-form reflection — what's hard right now. */
  struggles?: string;
  /** Free-form reflection — what went well. */
  wins?: string;
  /** Free-form plan for tomorrow. */
  planTomorrow?: string;
  carbsG?: number;
  fatG?: number;
  loggedMeals?: LoggedMealItem[];
  /** At most three; array order is the rank. Planning data, not a logged metric. */
  priorities?: DailyPriority[];
  /** Set when the user reviews and closes the day. */
  reviewedAt?: Timestamp;
  updatedAt: Timestamp;
}

// ---------------------------------------------------------------------------
// users/{uid}/prs/{prId}  (denormalized PR feed)
// ---------------------------------------------------------------------------

export interface PRDoc {
  exerciseId: string;
  /** Denormalized exercise name for cheap reads. */
  exerciseName: string;
  /** Canonical weight in **kg**. */
  weightKg: number;
  reps: number;
  /** Estimated 1RM in **kg** (Epley or similar; consumer of write decides). */
  e1RMKg: number;
  sessionId: string;
  /** Client-computed `YYYY-MM-DD` in user tz. */
  localDate: LocalDate;
  date: Timestamp;
  createdAt: Timestamp;
}

// ---------------------------------------------------------------------------
// users/{uid}/todos/{todoId}
// ---------------------------------------------------------------------------

export type TodoPriority = "low" | "medium" | "high";

export type TodoRecurrence = "none" | "daily" | "weekly";

export interface TodoDoc {
  title: string;
  /** Free-text note. Optional. */
  note?: string;
  done: boolean;
  priority?: TodoPriority;
  /** ISO `YYYY-MM-DD` in the user's tz; optional due date. */
  dueDate?: LocalDate;
  /** Server timestamp marking when `done` flipped true. */
  completedAt?: Timestamp;
  /** If set, completion auto-creates the next instance with bumped dueDate. */
  recurrence?: TodoRecurrence;
  /** Optional project board membership. */
  projectId?: string;
  projectColumnId?: string;
  projectOrder?: number;
  /** Column to move into when completed, if the project defines one. */
  projectCompletedColumnId?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

// ---------------------------------------------------------------------------
// users/{uid}/projects/{projectId}
// ---------------------------------------------------------------------------

export interface ProjectColumn {
  id: string;
  name: string;
  order: number;
}

export type ProjectType = "dev" | "content";
export type ProjectContentPlatform =
  | "youtube"
  | "tiktok"
  | "instagram"
  | "x"
  | "blog"
  | "newsletter"
  | "podcast";

export interface ProjectDoc {
  name: string;
  type?: ProjectType;
  description?: string;
  repositoryUrl?: string;
  techStack?: string[];
  topic?: string;
  contentPlatforms?: ProjectContentPlatform[];
  columns: ProjectColumn[];
  archived: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

// ---------------------------------------------------------------------------
// users/{uid}/nori/threads/{threadId} and .../messages/{msgId}
// ---------------------------------------------------------------------------

export interface NoriThread {
  /** Human-readable title — first user message, truncated to ~80 chars. */
  title: string;
  /** Set by the most recent message write so threads can be ordered. */
  lastMessageAt: Timestamp;
  createdAt: Timestamp;
}

export type NoriMessageRole = "user" | "assistant" | "tool";

export interface NoriToolCall {
  /** Stable id returned by the LLM. Used to match assistant call → tool result. */
  id: string;
  /** Tool name (e.g. "add_todo"). */
  name: string;
  /** Stringified JSON args. */
  arguments: string;
  /** Did the user confirm this write? Read tools are auto-true. */
  confirmed?: boolean;
  /** Was the tool executed (regardless of pass/fail)? */
  executed?: boolean;
}

export interface NoriMessage {
  threadId: string;
  role: NoriMessageRole;
  content: string;
  /** Present on `assistant` messages that proposed tool calls. */
  toolCalls?: NoriToolCall[];
  /** Present on `tool` messages — the id of the assistant tool_call this answers. */
  toolCallId?: string;
  createdAt: Timestamp;
}

// ---------------------------------------------------------------------------
// Routine time blocks
// ---------------------------------------------------------------------------

/**
 * A user-defined time-of-day category for grouping routines.
 * Stored inline on the user's profile doc (`Profile.routineTimeBlocks`).
 *
 * Examples: "Morning", "After Workout", "Before Bed".
 */
export interface RoutineTimeBlock {
  /** Stable slug-style id, e.g. "morning", "before-bed", "custom-1". */
  id: string;
  /** Display name, e.g. "After Waking Up". */
  label: string;
  /** Lucide icon name for display, e.g. "Sunrise", "Moon". */
  icon: string;
  /** 0-based sort order across all blocks. */
  order: number;
}

// ---------------------------------------------------------------------------
// users/{uid}/routines/{routineId}
// ---------------------------------------------------------------------------

/**
 * A tracked habit with a custom weekly schedule. Unlike a recurring todo,
 * a routine isn't a one-shot task you delete after completion — it's a
 * persistent expectation that tracks streaks over time.
 *
 * `weekdays` is a list of integers 0..6 where 0=Sun, 1=Mon, ..., 6=Sat (matches
 * JS Date.getDay()). Empty list is invalid; "every day" stores [0..6].
 *
 * `done` is a map of localDate (YYYY-MM-DD in user's tz) → true for days
 * the user has checked off. Days not in the map are implicitly not-done.
 * Stored inline on the doc — bounded growth (one entry per scheduled day,
 * well under Firestore's 1MB doc cap for any reasonable lifetime).
 */
export interface RoutineDoc {
  name: string;
  /** 0=Sun..6=Sat */
  weekdays: number[];
  /** Paused routines are listed but not counted in today's progress. */
  active: boolean;
  /** Map of `YYYY-MM-DD` → true for days the user checked it off. */
  done: Record<string, boolean>;
  /** Which time block this routine belongs to. Matches a `RoutineTimeBlock.id`. */
  timeBlock?: string;
  /** Sort order within the time block (0-based). */
  order?: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

// ---------------------------------------------------------------------------
// users/{uid}/expenses/{expenseId}
// ---------------------------------------------------------------------------

/** Seeded category set. Stored value on `ExpenseDoc` is a free-form string, so
 *  users can add their own categories from settings. This type is exported as a
 *  convenience for built-in display labels. */
export type ExpenseCategory =
  | "food"
  | "groceries"
  | "transport"
  | "rent"
  | "utilities"
  | "subscriptions"
  | "entertainment"
  | "health"
  | "shopping"
  | "savings"
  | "income"
  | "other";

export interface ExpenseDoc {
  /** Amount in minor units of the currency (e.g. cents). Always positive; sign comes from `kind`. */
  amountMinor: number;
  /** ISO 4217 currency code, e.g. "USD", "PHP". Stored as-entered. */
  currency: string;
  /**
   * "expense" subtracts from totals, "income" adds. "transfer" moves money
   * between two of the user's accounts and never counts toward either total.
   */
  kind: "expense" | "income" | "transfer";
  /** Linked account/cash balance; the source account for a transfer. Optional only for entries saved before account linking. */
  accountId?: string;
  /** Account name at the time of entry, retained for transaction history. */
  accountName?: string;
  /** Signed adjustment applied to the linked account, in that account's minor units. */
  accountBalanceDeltaMinor?: number;
  /** Currency used for accountBalanceDeltaMinor. */
  accountBalanceCurrency?: string;
  /** Destination account. Present only when `kind` is "transfer". */
  toAccountId?: string;
  /** Destination account name at the time of entry. */
  toAccountName?: string;
  /** Positive adjustment applied to the destination, in that account's minor units. */
  toAccountBalanceDeltaMinor?: number;
  /** Currency used for toAccountBalanceDeltaMinor. */
  toAccountBalanceCurrency?: string;
  /** Category — built-in (`ExpenseCategory`) OR a user-defined custom string. */
  category: string;
  /** Optional short note ("lunch w/ john"). */
  note?: string;
  /** Client-computed `YYYY-MM-DD` in user tz. */
  localDate: LocalDate;
  date: Timestamp;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

// ---------------------------------------------------------------------------
// users/{uid}/budgets/{budgetId}
// ---------------------------------------------------------------------------

export type BudgetMode = "allowance" | "monthly";

export interface BudgetDoc {
  name: string;
  mode: BudgetMode;
  /** Budget amount in minor units of the currency (e.g. cents). */
  amountMinor: number;
  /** Per-category spending limits in minor units, scoped to this budget period. */
  categoryBudgetsMinor?: Record<string, number>;
  /** ISO 4217 currency code, e.g. "USD", "PHP". */
  currency: string;
  /** Client-computed `YYYY-MM-DD` start of this budget period. */
  startDate: LocalDate;
  /** Client-computed `YYYY-MM-DD` end of this budget period. */
  endDate: LocalDate;
  /** Only one active budget is used for the spending dashboard. */
  active: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

// ---------------------------------------------------------------------------
// users/{uid}/recurringFees/{feeId}
// ---------------------------------------------------------------------------

export type RecurringFeeCadence = "weekly" | "monthly" | "yearly";

export interface RecurringFeeDoc {
  name: string;
  /** Legacy records without a kind are recurring. Pay Later items are one-time reminders. */
  kind?: "recurring" | "pay_later";
  /** Amount in minor units of the currency (e.g. cents). Always positive. */
  amountMinor: number;
  /** ISO 4217 currency code, e.g. "USD", "PHP". */
  currency: string;
  /** Category — built-in (`ExpenseCategory`) OR a user-defined custom string. */
  category: string;
  /** Recurring schedule; absent for a one-time Pay Later reminder. */
  cadence?: RecurringFeeCadence;
  /** Day of month for monthly/yearly fees, clamped 1..31. */
  billingDay?: number;
  /** ISO MM-DD for yearly fees when known. */
  billingMonthDay?: string;
  /** ISO YYYY-MM-DD override for the next known charge date. */
  nextDueDate?: LocalDate;
  active: boolean;
  note?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

// ---------------------------------------------------------------------------
// users/{uid}/portfolio/{holdingId}
// ---------------------------------------------------------------------------

export type HoldingCategory = "stock" | "etf" | "crypto" | "cash" | "other";

export interface PortfolioHoldingDoc {
  /** Stock / ETF ticker symbol. */
  ticker: string;
  /** Display name for the holding. */
  name: string;
  /** Shares or coins held. */
  shares?: number;
  /** Direct total dollar amount ($) held in this position. */
  totalAmount?: number;
  /** USD Amount in brokerage wallet. */
  usdAmount?: number;
  /** Average purchase cost basis per share (in USD). */
  costBasisPerShare?: number;
  category: HoldingCategory;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

// ---------------------------------------------------------------------------
// users/{uid}/accounts/{accountId}
// ---------------------------------------------------------------------------

export type AccountType = "checking" | "savings" | "credit" | "emergency" | "cash";
export type AccountCardBrand =
  | "gotyme"
  | "bpi"
  | "gcash"
  | "unionbank"
  | "bdo"
  | "maya"
  | "maribank"
  | "wallet"
  | "other";

export interface AccountBalanceDoc {
  name: string;
  type: AccountType;
  /** Saved card artwork selection; optional for accounts created before this field existed. */
  cardBrand?: AccountCardBrand;
  /** Marks the persistent default cash wallet created for this user. */
  isDefaultCashWallet?: boolean;
  /** Stored in minor units (e.g. cents). Positive for assets, negative for credit/debts. */
  balanceMinor: number;
  currency: string;
  updatedAt: Timestamp;
}

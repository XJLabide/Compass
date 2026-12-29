"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Archive, Plus, Search } from "lucide-react";
import { serverTimestamp, setDoc, updateDoc } from "firebase/firestore";

import { EXERCISE_MASTER, type SeedExercise } from "@/lib/data/exerciseMaster";
import { inferCategory, mapApiMuscle } from "@/lib/data/muscleMapping";
import { exercisePath } from "@/lib/db/paths";
import type {
  Exercise,
  ExerciseCategory,
  MuscleGroup,
} from "@/lib/db/types";
import { suggestSubstitutes } from "@/lib/workout/exerciseSubs";
import { generateCustomId } from "@/lib/workout/customExerciseId";
import { getRecent, pushRecent } from "@/lib/workout/recentExercises";
import { InlineError } from "@/components/ui/Card";
import Choice from "@/components/ui/Choice";
import { FIELD_CLASS, FIELD_LABEL_CLASS, TextField } from "@/components/ui/Field";
import PageDialog, { PageDialogBody } from "@/components/ui/PageDialog";
import Skeleton from "@/components/ui/Skeleton";
import { CARD_BUTTON_CLASS, SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";

/**
 * Modal that picks a replacement exercise for a swap, or any exercise for an
 * "add" action. When `forExerciseId` is provided, the top section shows
 * smart substitutes (same primary muscle, ranked by same-category first).
 *
 * Picker sections (top to bottom):
 *   1. Muscle filter chips
 *   2. Recent (if any items in localStorage)
 *   3. Suggestions (same-muscle as `forExerciseId`, swap mode only) /
 *      Common adds (add mode)
 *   4. All exercises grouped by muscle, filtered by chip + search
 *   5. "+ Create custom exercise" button (and inline form)
 *
 * Pool: merge of `EXERCISE_MASTER` + user's `users/{uid}/exercises/*` (passed
 * in by the caller via `pool`). User-created exercises win on id conflict.
 */
export interface ExerciseSwapPickerProps {
  open: boolean;
  /** Authenticated user id — required for "Create custom exercise" writes. */
  uid: string;
  /**
   * Search universe: typically `EXERCISE_MASTER ∪ user's exercises`. We use
   * this for suggestions, recent lookups, and the "All exercises" list.
   */
  pool: ReadonlyArray<{
    id: string;
    name: string;
    primaryMuscle: string;
    category: string;
    /** Alternative names — used for dedup against the library-search results. */
    aliases?: string[];
    /** ExerciseDB id — used for exact dedup against library-search results. */
    apiId?: string;
    /** "master" | "api" | "custom" — present on user docs; undefined on master entries passed directly. */
    source?: string;
    /** Soft-delete flag. Archived entries are already filtered before pool is built. */
    archived?: boolean;
  }>;
  /** Original exercise id being replaced. Omit for "add new" flow. */
  forExerciseId?: string;
  /** Hide these ids from the list (already-planned in the parent edit dialog). */
  excludeIds?: string[];
  /**
   * Called when the user picks an exercise. The optional `name` is provided
   * by the picker on paths where the canonical display name is known locally
   * (create-custom, library-add, pool selection) so the parent can render
   * the name immediately instead of momentarily showing the raw id while the
   * user-exercises snapshot catches up.
   */
  onPick: (newExerciseId: string, name?: string) => void;
  onCancel: () => void;
}

// Curated "common adds" for the add-exercise flow — one or two popular picks
// per primary muscle, ordered to feel like a typical accessory menu.
const COMMON_ADD_IDS = [
  "bench-press",
  "barbell-row",
  "overhead-press",
  "back-squat",
  "deadlift",
  "lat-pulldown",
  "barbell-curl",
  "tricep-pushdown",
  "lateral-raise",
  "hip-thrust",
  "plank",
];

/** Order matches the chip strip below. Sourced from the `MuscleGroup` enum. */
const MUSCLE_FILTERS: MuscleGroup[] = [
  "chest",
  "back",
  "shoulders",
  "biceps",
  "triceps",
  "quads",
  "hamstrings",
  "glutes",
  "calves",
  "core",
  "forearms",
  "other",
];

const CATEGORY_OPTIONS: ExerciseCategory[] = [
  "compound",
  "isolation",
  "accessory",
  "cardio",
  "other",
];

const RECENT_SHOWN = 5;

/**
 * Canonical form of an exercise name for dedup comparison.
 *
 * Strips everything that isn't a letter or digit, so "Bench Press",
 * "bench-press", and "BENCH  press" all collapse to "benchpress".
 */
function normalizedName(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

/** Shape of a single result row returned by `/api/exercises/search`. */
interface LibrarySearchResult {
  apiId: string;
  name: string;
  gifUrl: string;
  bodyParts: string[];
  targetMuscles: string[];
  secondaryMuscles: string[];
  equipments: string[];
  instructions: string[];
}

/** Resolved dedup outcome for one library-search row. */
type DedupOutcome =
  | { kind: "new" }
  | { kind: "match"; existingId: string; existingName: string };

const SEARCH_DEBOUNCE_MS = 400;
const SEARCH_MIN_LEN = 2;

export default function ExerciseSwapPicker({
  open,
  uid,
  pool,
  forExerciseId,
  excludeIds,
  onPick,
  onCancel,
}: ExerciseSwapPickerProps) {
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [muscleFilter, setMuscleFilter] = useState<MuscleGroup | null>(null);
  const [recentIds, setRecentIds] = useState<string[]>([]);

  // Create-custom inline form state.
  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createMuscle, setCreateMuscle] = useState<MuscleGroup>("chest");
  const [createCategory, setCreateCategory] =
    useState<ExerciseCategory>("accessory");
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // Archive confirmation state. Key = exercise id; value = true while confirm row is shown.
  const [archiveConfirming, setArchiveConfirming] = useState<string | null>(null);
  const [archiving, setArchiving] = useState<string | null>(null);
  /** Per-row archive error keyed by exerciseId. Rendered inline so failures
   *  (e.g. rules rejection) are visible instead of silently dismissed. */
  const [archiveErrors, setArchiveErrors] = useState<Record<string, string>>(
    {},
  );

  // Library-search state (Step 4: lazy ExerciseDB search).
  const [libQuery, setLibQuery] = useState("");
  const [libResults, setLibResults] = useState<LibrarySearchResult[]>([]);
  const [libLoading, setLibLoading] = useState(false);
  const [libError, setLibError] = useState<string | null>(null);
  const [libSearched, setLibSearched] = useState(false);
  /** Per-result row "adding to library" / inline error state. Keyed by apiId. */
  const [libAddingId, setLibAddingId] = useState<string | null>(null);
  const [libRowErrors, setLibRowErrors] = useState<Record<string, string>>({});
  const libAbortRef = useRef<AbortController | null>(null);


  // Reset state whenever the picker is opened. Read "recent" from localStorage
  // once at open time (it's a snapshot; updates don't need to be reactive).
  useEffect(() => {
    if (open) {
      setQuery("");
      setShowAll(false);
      setMuscleFilter(null);
      setRecentIds(getRecent());
      setCreateOpen(false);
      setCreateName("");
      setCreateMuscle("chest");
      setCreateCategory("accessory");
      setCreateError(null);
      setCreating(false);
      setLibQuery("");
      setLibResults([]);
      setLibLoading(false);
      setLibError(null);
      setLibSearched(false);
      setLibAddingId(null);
      setLibRowErrors({});
      setArchiveConfirming(null);
      setArchiving(null);
      setArchiveErrors({});
      libAbortRef.current?.abort();
      libAbortRef.current = null;
    }
  }, [open]);

  // Cancel any in-flight search when the picker unmounts.
  useEffect(() => {
    return () => {
      libAbortRef.current?.abort();
      libAbortRef.current = null;
    };
  }, []);

  const excludeSet = useMemo(() => {
    const s = new Set<string>(excludeIds ?? []);
    if (forExerciseId) s.add(forExerciseId);
    return s;
  }, [excludeIds, forExerciseId]);

  // Suggestions — either substitutes (swap flow) or common adds (add flow).
  // Reads from the merged pool, not EXERCISE_MASTER directly.
  const suggestions = useMemo(() => {
    if (forExerciseId) {
      return suggestSubstitutes(forExerciseId, pool).filter(
        (e) => !excludeSet.has(e.id),
      );
    }
    // Add flow: use the curated common-adds list, intersected with the pool
    // (so a seeded id that's been overridden by a user doc still resolves).
    const byId = new Map(pool.map((e) => [e.id, e] as const));
    return COMMON_ADD_IDS.map((id) => byId.get(id)).filter(
      (e): e is (typeof pool)[number] => !!e && !excludeSet.has(e.id),
    );
  }, [forExerciseId, excludeSet, pool]);

  // Recent ids, filtered to entries that still exist in the pool and aren't
  // excluded. Capped to the top `RECENT_SHOWN`.
  const recentItems = useMemo(() => {
    const byId = new Map(pool.map((e) => [e.id, e] as const));
    const out: (typeof pool)[number][] = [];
    for (const id of recentIds) {
      if (out.length >= RECENT_SHOWN) break;
      if (excludeSet.has(id)) continue;
      const entry = byId.get(id);
      if (entry) out.push(entry);
    }
    return out;
  }, [recentIds, pool, excludeSet]);

  // Full library minus excluded + muscle filter + search query.
  const filteredAll = useMemo(() => {
    const q = query.trim().toLowerCase();
    let base = pool.filter((e) => !excludeSet.has(e.id));
    if (muscleFilter) {
      base = base.filter((e) => e.primaryMuscle === muscleFilter);
    }
    if (q) {
      base = base.filter(
        (e) =>
          e.name.toLowerCase().includes(q) ||
          e.primaryMuscle.toLowerCase().includes(q),
      );
    }
    return base;
  }, [excludeSet, query, pool, muscleFilter]);

  // Group filtered library by primary muscle (alphabetic muscle, alphabetic name within).
  const grouped = useMemo(() => {
    const map = new Map<string, (typeof pool)[number][]>();
    filteredAll.forEach((e) => {
      const arr = map.get(e.primaryMuscle) ?? [];
      arr.push(e);
      map.set(e.primaryMuscle, arr);
    });
    const groups: Array<{ muscle: string; items: (typeof pool)[number][] }> = [];
    [...map.keys()]
      .sort((a, b) => a.localeCompare(b))
      .forEach((muscle) => {
        const items = (map.get(muscle) ?? []).sort((a, b) =>
          a.name.localeCompare(b.name),
        );
        groups.push({ muscle, items });
      });
    return groups;
  }, [filteredAll]);

  // Build a dedup index over the merged pool. Recomputed when the pool
  // changes. We index by:
  //   - apiId  (exact match against API result.apiId)
  //   - normalizedName(name) + each normalizedName(alias)
  const dedupIndex = useMemo(() => {
    const byApiId = new Map<string, { id: string; name: string }>();
    const byName = new Map<string, { id: string; name: string }>();
    for (const e of pool) {
      if (e.apiId) byApiId.set(e.apiId, { id: e.id, name: e.name });
      const nName = normalizedName(e.name);
      if (nName) byName.set(nName, { id: e.id, name: e.name });
      if (Array.isArray(e.aliases)) {
        for (const a of e.aliases) {
          const nAlias = normalizedName(a);
          if (nAlias) byName.set(nAlias, { id: e.id, name: e.name });
        }
      }
    }
    return { byApiId, byName };
  }, [pool]);

  // Decide for each result whether it already lives in our pool.
  const resolveDedup = useCallback(
    (r: LibrarySearchResult): DedupOutcome => {
      if (r.apiId) {
        const apiHit = dedupIndex.byApiId.get(r.apiId);
        if (apiHit) {
          return {
            kind: "match",
            existingId: apiHit.id,
            existingName: apiHit.name,
          };
        }
      }
      const nName = normalizedName(r.name);
      if (nName) {
        const nameHit = dedupIndex.byName.get(nName);
        if (nameHit) {
          return {
            kind: "match",
            existingId: nameHit.id,
            existingName: nameHit.name,
          };
        }
      }
      return { kind: "new" };
    },
    [dedupIndex],
  );

  // Debounced library search. Fires when libQuery is at least SEARCH_MIN_LEN
  // characters AND has not changed for SEARCH_DEBOUNCE_MS.
  useEffect(() => {
    if (!open) return;
    const q = libQuery.trim();
    if (q.length < SEARCH_MIN_LEN) {
      setLibResults([]);
      setLibError(null);
      setLibLoading(false);
      setLibSearched(false);
      libAbortRef.current?.abort();
      libAbortRef.current = null;
      return;
    }

    const handle = window.setTimeout(() => {
      // Cancel any previous in-flight request.
      libAbortRef.current?.abort();
      const ac = new AbortController();
      libAbortRef.current = ac;
      setLibLoading(true);
      setLibError(null);
      setLibRowErrors({});

      fetch(`/api/exercises/search?q=${encodeURIComponent(q)}`, {
        signal: ac.signal,
      })
        .then(async (res) => {
          const json = (await res.json().catch(() => null)) as
            | { results?: LibrarySearchResult[]; error?: string }
            | null;
          if (!res.ok) {
            throw new Error(json?.error ?? `Search failed (${res.status})`);
          }
          if (ac.signal.aborted) return;
          setLibResults(Array.isArray(json?.results) ? json!.results : []);
          setLibSearched(true);
          setLibLoading(false);
        })
        .catch((err: unknown) => {
          if ((err as { name?: string })?.name === "AbortError") return;
          const msg = err instanceof Error ? err.message : "Search failed";
          setLibError(msg);
          setLibResults([]);
          setLibSearched(true);
          setLibLoading(false);
        });
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(handle);
    };
  }, [libQuery, open]);

  if (!open) return null;

  const title = forExerciseId ? "Swap exercise" : "Add exercise";
  const showSearch = showAll || !!query;
  const hasMuscleOrSearch = !!muscleFilter || !!query;

  // ---------------------------------------------------------------------------
  // Handlers
  // ---------------------------------------------------------------------------

  function pick(exerciseId: string, nameHint?: string) {
    // Track the chosen id for the next "recent" render. The parent edit-flow
    // also calls pushRecent on swap-confirm; this covers the picker-only path
    // (e.g. add flow doesn't always go through a confirm dialog).
    pushRecent(exerciseId);
    // Resolve display name from the pool when the caller didn't supply one;
    // covers cases where we know the row we just clicked.
    const name =
      nameHint ?? pool.find((e) => e.id === exerciseId)?.name ?? undefined;
    onPick(exerciseId, name);
  }

  async function handleCreate() {
    const trimmed = createName.trim();
    if (!trimmed) {
      setCreateError("Name is required.");
      return;
    }
    if (trimmed.length > 100) {
      setCreateError("Name must be 100 characters or fewer.");
      return;
    }
    if (!createMuscle) {
      setCreateError("Pick a primary muscle.");
      return;
    }
    setCreating(true);
    setCreateError(null);
    try {
      const id = generateCustomId(trimmed);
      const payload: Omit<Exercise, "createdAt"> & { createdAt: unknown } = {
        name: trimmed,
        primaryMuscle: createMuscle,
        category: createCategory,
        seeded: false,
        createdAt: serverTimestamp(),
      };
      await setDoc(exercisePath(uid, id), payload as Exercise);
      // Immediately select it — the subscription in the parent will pick up
      // the new doc on the next snapshot tick. Pass the name through so the
      // parent doesn't flash the raw id while waiting for the snapshot.
      pushRecent(id);
      onPick(id, trimmed);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to create exercise.";
      setCreateError(message);
      setCreating(false);
    }
  }

  async function handleArchive(exerciseId: string) {
    setArchiving(exerciseId);
    // Clear any previous error for this row before retrying.
    setArchiveErrors((prev) => {
      if (!(exerciseId in prev)) return prev;
      const { [exerciseId]: _omit, ...rest } = prev;
      return rest;
    });
    try {
      await updateDoc(exercisePath(uid, exerciseId), {
        archived: true,
        updatedAt: serverTimestamp(),
      });
      // Row disappears on the next render because buildPickerPool filters archived.
      setArchiveConfirming(null);
    } catch (err) {
      // Surface the failure inline on the row so the user understands why the
      // exercise didn't disappear, and keep the confirm UI open so they can
      // retry or cancel. Previously this was swallowed silently.
      const message =
        err instanceof Error ? err.message : "Failed to archive exercise.";
      setArchiveErrors((prev) => ({ ...prev, [exerciseId]: message }));
    } finally {
      setArchiving(null);
    }
  }

  /** Dismiss the inline archive error for a row (called from Cancel). */
  function clearArchiveError(exerciseId: string) {
    setArchiveErrors((prev) => {
      if (!(exerciseId in prev)) return prev;
      const { [exerciseId]: _omit, ...rest } = prev;
      return rest;
    });
  }

  /**
   * Persist a library-search result as a new `users/{uid}/exercises/*` doc
   * and immediately select it. Mapped fields:
   *   - `primaryMuscle`: first targetMuscle that mapApiMuscle accepts (or
   *     scans secondaryMuscles as a last-ditch fallback). If nothing
   *     resolves we surface an inline error rather than picking a wrong bucket.
   *   - `secondaryMuscles`: deduped list of mapApiMuscle-recognised secondaries
   *   - `category`: inferCategory() on name + equipments
   *   - `aliases`: starts as `[result.name]`
   *   - `source: "api"`, `apiId: result.apiId`
   */
  async function handleAddFromLibrary(result: LibrarySearchResult) {
    setLibRowErrors((prev) => {
      if (!(result.apiId in prev)) return prev;
      const { [result.apiId]: _omit, ...rest } = prev;
      return rest;
    });

    // Resolve a primary muscle. Walk targetMuscles first, then secondaries.
    let primary: MuscleGroup | null = null;
    for (const m of result.targetMuscles) {
      const mapped = mapApiMuscle(m);
      if (mapped) {
        primary = mapped;
        break;
      }
    }
    if (!primary) {
      for (const m of result.secondaryMuscles) {
        const mapped = mapApiMuscle(m);
        if (mapped) {
          primary = mapped;
          break;
        }
      }
    }
    if (!primary) {
      setLibRowErrors((prev) => ({
        ...prev,
        [result.apiId]:
          "Couldn't map this exercise's muscle group. Try Create custom.",
      }));
      return;
    }

    // Secondary muscles — keep only ones we recognise, deduped.
    const secondarySet = new Set<MuscleGroup>();
    for (const m of result.secondaryMuscles) {
      const mapped = mapApiMuscle(m);
      if (mapped && mapped !== primary) secondarySet.add(mapped);
    }

    const id = generateCustomId(result.name);
    const payload: Omit<Exercise, "createdAt"> & { createdAt: unknown } = {
      name: result.name,
      primaryMuscle: primary,
      category: inferCategory(result.name, result.equipments),
      seeded: false,
      source: "api",
      apiId: result.apiId || undefined,
      gifUrl: result.gifUrl || undefined,
      instructions:
        result.instructions.length > 0 ? result.instructions : undefined,
      equipments: result.equipments.length > 0 ? result.equipments : undefined,
      secondaryMuscles: secondarySet.size > 0 ? [...secondarySet] : undefined,
      aliases: [result.name],
      createdAt: serverTimestamp(),
    };

    setLibAddingId(result.apiId || id);
    try {
      await setDoc(exercisePath(uid, id), payload as Exercise);
      pushRecent(id);
      // Pass the name through so the parent doesn't flash the raw id while
      // waiting for the user-exercises snapshot.
      onPick(id, result.name);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to add to library.";
      setLibRowErrors((prev) => ({
        ...prev,
        [result.apiId]: message,
      }));
      setLibAddingId(null);
    }
  }

  const custom = (
    <section aria-label="Create custom exercise" className="border-t border-white/10 pt-4">
      {createOpen ? (
        <div className="space-y-4">
          <TextField
            id="custom-exercise-name"
            label="Name"
            autoFocus
            maxLength={100}
            value={createName}
            onChange={(e) => setCreateName(e.target.value)}
            placeholder="Hack Squat"
          />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="custom-exercise-muscle" className={FIELD_LABEL_CLASS}>
                Main muscle
              </label>
              <select
                id="custom-exercise-muscle"
                value={createMuscle}
                onChange={(e) => setCreateMuscle(e.target.value as MuscleGroup)}
                className={`${FIELD_CLASS} mt-2 h-11 capitalize`}
              >
                {MUSCLE_FILTERS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="custom-exercise-category" className={FIELD_LABEL_CLASS}>
                Category
              </label>
              <select
                id="custom-exercise-category"
                value={createCategory}
                onChange={(e) => setCreateCategory(e.target.value as ExerciseCategory)}
                className={`${FIELD_CLASS} mt-2 h-11 capitalize`}
              >
                {CATEGORY_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void handleCreate()}
              disabled={creating}
              className={SUBMIT_BUTTON_CLASS}
            >
              {creating ? "Creating..." : "Create"}
            </button>
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              disabled={creating}
              className={CARD_BUTTON_CLASS}
            >
              Cancel
            </button>
          </div>
          <InlineError>{createError}</InlineError>
        </div>
      ) : (
        <button type="button" onClick={() => setCreateOpen(true)} className={CARD_BUTTON_CLASS}>
          <Plus aria-hidden="true" className="h-4 w-4" />
          Create custom exercise
        </button>
      )}
    </section>
  );

  return (
    <PageDialog
      open
      onOpenChange={(next) => {
        if (!next) onCancel();
      }}
      title={title}
      description="Pick one below, search the full library, or create your own."
    >
      <PageDialogBody>
        <div className="space-y-5 pt-1">
          <div
            role="group"
            aria-label="Muscle"
            className="-mx-4 flex gap-2 overflow-x-auto px-4 py-0.5 [scrollbar-width:none] sm:-mx-6 sm:px-6 [&::-webkit-scrollbar]:hidden"
          >
            <Choice
              selected={muscleFilter === null}
              onClick={() => setMuscleFilter(null)}
              className="shrink-0"
            >
              All
            </Choice>
            {MUSCLE_FILTERS.map((m) => (
              <Choice
                key={m}
                selected={muscleFilter === m}
                onClick={() => setMuscleFilter(m)}
                className="shrink-0 capitalize"
              >
                {m}
              </Choice>
            ))}
          </div>

          {showSearch ? (
            <SearchField
              autoFocus
              label="Search exercises"
              value={query}
              onChange={setQuery}
            />
          ) : null}

          {!hasMuscleOrSearch && recentItems.length > 0 ? (
            <ExerciseGroup title="Recent">
              {recentItems.map((e) => (
                <li key={e.id}>
                  <ExerciseButton name={e.name} detail={e.primaryMuscle} onPick={() => pick(e.id)} />
                </li>
              ))}
            </ExerciseGroup>
          ) : null}

          {!hasMuscleOrSearch && suggestions.length > 0 ? (
            <div>
              <ExerciseGroup title={forExerciseId ? "Suggestions" : "Common adds"}>
                {suggestions.map((e) => (
                  <li key={e.id}>
                    <ExerciseButton
                      name={e.name}
                      detail={`${e.primaryMuscle}, ${e.category}`}
                      onPick={() => pick(e.id)}
                    />
                  </li>
                ))}
              </ExerciseGroup>
              {!showAll ? (
                <button
                  type="button"
                  onClick={() => setShowAll(true)}
                  className={`${CARD_BUTTON_CLASS} mt-2`}
                >
                  Show all exercises
                </button>
              ) : null}
            </div>
          ) : null}

          {showAll || hasMuscleOrSearch || suggestions.length === 0 ? (
            grouped.length === 0 ? (
              <p className="text-sm text-neutral-400">No exercise matches that.</p>
            ) : (
              grouped.map((g) => (
                <ExerciseGroup key={g.muscle} title={g.muscle}>
                  {g.items.map((e) => (
                    <li key={e.id}>
                      {archiveConfirming === e.id ? (
                        <div className="py-2 text-sm">
                          <p className="break-words text-neutral-100">
                            Archive {e.name}? Old logged sets keep this name.
                          </p>
                          <div className="mt-2 flex gap-2">
                            <button
                              type="button"
                              disabled={archiving === e.id}
                              onClick={() => void handleArchive(e.id)}
                              className={CARD_BUTTON_CLASS}
                            >
                              {archiving === e.id
                                ? "Archiving..."
                                : archiveErrors[e.id]
                                  ? "Try again"
                                  : "Archive"}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                clearArchiveError(e.id);
                                setArchiveConfirming(null);
                              }}
                              className={CARD_BUTTON_CLASS}
                            >
                              Cancel
                            </button>
                          </div>
                          <InlineError>{archiveErrors[e.id]}</InlineError>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1">
                          <ExerciseButton
                            name={e.name}
                            detail={e.category}
                            onPick={() => pick(e.id)}
                          />
                          {/* Only exercises the user added can be archived. */}
                          {e.source === "api" || e.source === "custom" ? (
                            <button
                              type="button"
                              onClick={() => setArchiveConfirming(e.id)}
                              aria-label={`Archive ${e.name}`}
                              className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-neutral-400 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
                            >
                              <Archive aria-hidden="true" className="h-4 w-4" />
                            </button>
                          ) : null}
                        </div>
                      )}
                    </li>
                  ))}
                </ExerciseGroup>
              ))
            )
          ) : null}

          <section aria-labelledby="library-heading" className="border-t border-white/10 pt-4">
            <h3 id="library-heading" className="mb-2 text-sm font-semibold text-white">
              Can&apos;t find it?
            </h3>
            <SearchField
              label="Search 1500+ exercises online"
              value={libQuery}
              onChange={setLibQuery}
            />
            <InlineError>
              {libError ? "Couldn't reach the exercise library. Try again later." : null}
            </InlineError>

            {libLoading ? (
              <ul aria-hidden="true" className="mt-2 divide-y divide-white/10">
                {[0, 1, 2].map((row) => (
                  <li key={row} className="flex items-center gap-3 py-3">
                    <Skeleton className="h-14 w-14 shrink-0" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-4 w-3/4" />
                      <Skeleton className="h-3 w-1/2" />
                    </div>
                  </li>
                ))}
              </ul>
            ) : null}

            {!libLoading &&
            !libError &&
            libSearched &&
            libResults.length === 0 &&
            libQuery.trim().length >= SEARCH_MIN_LEN ? (
              <p className="mt-3 text-sm text-neutral-400">
                Nothing found. Try another search, or create it below.
              </p>
            ) : null}

            {!libLoading && libResults.length > 0 ? (
              <ul className="mt-2 divide-y divide-white/10">
                {libResults.map((r) => {
                  const dedup = resolveDedup(r);
                  const adding = libAddingId === r.apiId;
                  const about = [r.targetMuscles[0] || r.bodyParts[0], r.equipments[0]]
                    .filter(Boolean)
                    .join(", ");
                  return (
                    <li key={r.apiId || r.name} className="py-3 text-sm">
                      <div className="flex items-center gap-3">
                        {r.gifUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element -- animated GIFs from external host; next/image cannot animate them
                          <img
                            src={r.gifUrl}
                            alt=""
                            loading="lazy"
                            width={56}
                            height={56}
                            className="h-14 w-14 shrink-0 rounded-lg bg-white object-cover"
                          />
                        ) : null}
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 break-words text-neutral-100">{r.name}</p>
                          <p className="text-neutral-400 first-letter:uppercase">{about}</p>
                        </div>
                        {dedup.kind === "match" ? (
                          <button
                            type="button"
                            onClick={() => pick(dedup.existingId, dedup.existingName)}
                            className={CARD_BUTTON_CLASS}
                          >
                            Select
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleAddFromLibrary(r)}
                            disabled={adding}
                            aria-label={`Add ${r.name} to library`}
                            className={CARD_BUTTON_CLASS}
                          >
                            {adding ? "Adding..." : "Add"}
                          </button>
                        )}
                      </div>
                      {dedup.kind === "match" ? (
                        <p className="mt-1 text-neutral-400">
                          Already in your exercises: {dedup.existingName}
                        </p>
                      ) : null}
                      <InlineError>{libRowErrors[r.apiId]}</InlineError>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </section>

          {custom}
        </div>
      </PageDialogBody>
    </PageDialog>
  );
}

function SearchField({
  label,
  value,
  onChange,
  autoFocus,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoFocus?: boolean;
}) {
  return (
    <div className="relative">
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
      />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        autoFocus={autoFocus}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={`${FIELD_CLASS} h-11 pl-9`}
      />
    </div>
  );
}

function ExerciseGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h3 className="text-sm font-semibold text-white first-letter:uppercase">{title}</h3>
      <ul className="mt-1 divide-y divide-white/10">{children}</ul>
    </section>
  );
}

function ExerciseButton({
  name,
  detail,
  onPick,
}: {
  name: string;
  detail: string;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onPick}
      className="-mx-2 flex min-h-12 w-[calc(100%+1rem)] min-w-0 flex-1 items-center justify-between gap-3 rounded-lg px-2 py-2 text-left text-sm transition-colors hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white"
    >
      <span className="line-clamp-2 min-w-0 break-words text-neutral-100">{name}</span>
      <span className="shrink-0 text-neutral-400 first-letter:uppercase">{detail}</span>
    </button>
  );
}

/**
 * Build the picker's pool from the seeded master + user's exercises.
 *
 * User docs take precedence on id collision (so a user can override a
 * seeded exercise's name/muscle/category without forking the seed list).
 *
 * Exported so the dialog and other consumers share one merge implementation.
 */
export function buildPickerPool(
  userExercises: ReadonlyArray<{ id: string; ex: Exercise }>,
): Array<{
  id: string;
  name: string;
  primaryMuscle: string;
  category: string;
  aliases?: string[];
  apiId?: string;
  source?: string;
}> {
  const byId = new Map<
    string,
    {
      id: string;
      name: string;
      primaryMuscle: string;
      category: string;
      aliases?: string[];
      apiId?: string;
      source?: string;
    }
  >();
  EXERCISE_MASTER.forEach((e: SeedExercise) => {
    byId.set(e.id, {
      id: e.id,
      name: e.name,
      primaryMuscle: e.primaryMuscle,
      category: e.category,
      aliases: e.aliases,
      apiId: e.apiId,
    });
  });
  userExercises
    .filter(({ ex }) => !ex.archived)
    .forEach(({ id, ex }) => {
      byId.set(id, {
        id,
        name: ex.name,
        primaryMuscle: ex.primaryMuscle,
        category: ex.category,
        aliases: ex.aliases,
        apiId: ex.apiId,
        source: ex.source,
      });
    });
  return [...byId.values()];
}

"use client";

import { useCallback, useMemo, useState, type FormEvent } from "react";
import { arrayUnion, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { Plus, X } from "lucide-react";

import Card, { InlineError } from "@/components/ui/Card";
import { FIELD_CLASS } from "@/components/ui/Field";
import { useUserData } from "@/lib/data/UserDataProvider";
import { profilePath } from "@/lib/db/paths";
import {
  SEEDED_CATEGORIES,
  displayCategory,
  normalizeCategory,
} from "@/lib/money/categories";
import { SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";

/**
 * Settings section for managing user-defined expense categories.
 *
 * Storage: `profile.customCategories: string[]`. Seeded categories (food,
 * transport, etc.) are always available and cannot be removed — this UI only
 * surfaces the user-extensible slice.
 */
export default function CustomCategoriesSection() {
  const { uid, profile } = useUserData();
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const custom = useMemo(
    () => profile?.customCategories ?? [],
    [profile?.customCategories],
  );

  const seededSet = useMemo(() => new Set<string>(SEEDED_CATEGORIES), []);

  const handleAdd = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      if (!uid || saving) return;
      const id = normalizeCategory(draft);
      if (!id) return;
      if (seededSet.has(id)) {
        setError("That's already a built-in category.");
        return;
      }
      if (custom.includes(id)) {
        setError("You've already added that category.");
        return;
      }
      if (custom.length >= 50) {
        setError("You can have up to 50 of your own categories.");
        return;
      }
      setError(null);
      setSaving(true);
      // Cleared now, so the next one can be typed while this one saves.
      setDraft("");
      try {
        // Use updateDoc with arrayUnion when the doc exists. If the profile
        // doesn't have customCategories yet, fall back to setDoc with merge.
        try {
          await updateDoc(profilePath(uid), {
            customCategories: arrayUnion(id),
            updatedAt: serverTimestamp(),
          });
        } catch {
          await setDoc(
            profilePath(uid),
            {
              customCategories: [...custom, id],
              updatedAt: serverTimestamp(),
            },
            { merge: true },
          );
        }
      } catch (err) {
        console.error("Adding the category failed", err);
        setDraft((typed) => typed || draft);
        setError("Couldn't add that category. Try again.");
      } finally {
        setSaving(false);
      }
    },
    [uid, draft, custom, seededSet, saving],
  );

  const handleRemove = useCallback(
    async (id: string) => {
      if (!uid || saving) return;
      setSaving(true);
      setError(null);
      try {
        const next = custom.filter((c) => c !== id);
        // Also strip the deleted category from any budgets that referenced it.
        const budgets = { ...(profile?.budgets ?? {}) };
        delete budgets[id];
        await setDoc(
          profilePath(uid),
          {
            customCategories: next,
            budgets,
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );
      } catch (err) {
        console.error("Removing the category failed", err);
        setError("Couldn't remove that category. Try again.");
      } finally {
        setSaving(false);
      }
    },
    [uid, custom, profile?.budgets, saving],
  );

  return (
    <Card id="settings-categories" title="Expense categories">
      <p className="text-sm text-neutral-400">
        Food, transport and the other built-in ones are always there. Add your own to use them for
        expenses and budgets.
      </p>
      <form onSubmit={handleAdd} className="mt-4 flex gap-2 sm:max-w-md">
        <input
          type="text"
          aria-label="New category"
          autoComplete="off"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="e.g. Coffee"
          maxLength={32}
          className={`${FIELD_CLASS} h-11 min-w-0 flex-1`}
        />
        <button
          type="submit"
          disabled={saving || !normalizeCategory(draft)}
          className={SUBMIT_BUTTON_CLASS}
        >
          <Plus aria-hidden="true" className="h-4 w-4" />
          Add
        </button>
      </form>
      <InlineError>{error}</InlineError>
      {custom.length > 0 ? (
        <ul aria-label="Your categories" className="mt-4 flex flex-wrap gap-2">
          {custom.map((id) => (
            <li
              key={id}
              className="flex min-w-0 max-w-full items-center rounded-full bg-[#2a2a2e] pl-4 text-sm text-neutral-100"
            >
              <span className="min-w-0 truncate">{displayCategory(id)}</span>
              <button
                type="button"
                onClick={() => handleRemove(id)}
                disabled={saving}
                aria-label={`Remove ${displayCategory(id)}`}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-neutral-400 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white disabled:opacity-50"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}

"use client";

import { useEffect, useState } from "react";
import { getDoc } from "firebase/firestore";

import Card, { InlineError } from "@/components/ui/Card";
import { getFirebaseAuth } from "@/lib/firebase";
import { sessionPath } from "@/lib/db/paths";
import { shortDate } from "@/lib/today/dates";
import { CARD_BUTTON_CLASS } from "@/lib/ui/heroStyles";

/** Asks whether a workout from the watch is one that was also logged here. */
export default function WatchLinkCard({
  uid,
  workoutUUID,
  candidates,
}: {
  uid: string;
  workoutUUID: string;
  /** Ids of the Compass activities it could be. */
  candidates: string[];
}) {
  const [labels, setLabels] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const candidateKey = candidates.join(",");

  useEffect(() => {
    let cancelled = false;
    const ids = candidateKey ? candidateKey.split(",") : [];
    void Promise.all(
      ids.map(async (id) => {
        const data = (await getDoc(sessionPath(uid, id))).data();
        return [id, data ? `${data.name}, ${shortDate(data.localDate)}` : ""] as const;
      }),
    )
      .then((entries) => {
        if (!cancelled) setLabels(Object.fromEntries(entries));
      })
      .catch((cause) => console.error("Loading the possible matches failed", cause));
    return () => {
      cancelled = true;
    };
  }, [uid, candidateKey]);

  // The page updates by itself once the server has saved the answer.
  const link = async (sessionId: string | null) => {
    setSaving(true);
    setError(null);
    try {
      const token = await getFirebaseAuth().currentUser?.getIdToken();
      const response = await fetch("/api/fitness/conduit/link", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ workoutUUID, sessionId }),
      });
      if (!response.ok) {
        const { error: reason } = (await response.json().catch(() => ({}))) as { error?: string };
        // A conflict explains itself, such as "already linked".
        setError(
          (response.status === 409 && reason) || "Couldn't save your answer. Try again.",
        );
      }
    } catch (cause) {
      console.error("Linking the workout failed", cause);
      setError("Couldn't save your answer. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card id="watch-link" title="Did you also log this in Compass?">
      <p className="text-sm text-neutral-400">
        Pick the same workout so it counts once, or keep them separate.
      </p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {candidates.map((id) => (
          <button
            key={id}
            type="button"
            disabled={saving}
            onClick={() => void link(id)}
            className={`${CARD_BUTTON_CLASS} !shrink break-words py-2`}
          >
            {labels[id] || "Compass workout"}
          </button>
        ))}
        <button
          type="button"
          disabled={saving}
          onClick={() => void link(null)}
          className={CARD_BUTTON_CLASS}
        >
          Keep separate
        </button>
      </div>
      <InlineError>{error}</InlineError>
    </Card>
  );
}

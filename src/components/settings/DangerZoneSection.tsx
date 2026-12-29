"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";

import { useAuth } from "@/lib/auth/useAuth";
import { wipeAllUserData } from "@/lib/data/wipeAll";
import Card, { InlineError } from "@/components/ui/Card";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { CARD_BUTTON_CLASS } from "@/lib/ui/heroStyles";

/**
 * Settings section for irreversible account actions. Currently:
 *   - Delete everything: wipes all Firestore data under users/{uid}/...
 *     and signs the user out. On next sign-in, the seed runs fresh so
 *     they re-onboard from a clean slate.
 *
 * Two-tap confirm via ConfirmDialog. The destructive button uses the danger
 * tone + an explicit "delete everything" verb so it's never confused with
 * a less-final action like "sign out".
 */
export default function DangerZoneSection() {
  const { user, signOut } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);

  const handleConfirm = useCallback(async () => {
    if (!user?.uid) return;
    setBusy(true);
    setError(null);
    setProgress("Wiping your data…");
    try {
      const report = await wipeAllUserData(user.uid);
      setProgress(`Removed ${report.total} document${report.total === 1 ? "" : "s"}. Signing out…`);
      await signOut();
      router.replace("/login");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to delete your data.",
      );
      setBusy(false);
      setProgress(null);
    }
  }, [user?.uid, signOut, router]);

  return (
    <Card id="settings-delete" title="Delete your data">
      <p className="max-w-prose text-sm text-neutral-400">
        Removes every todo, expense, routine, workout, daily log and Nori chat for good, then signs
        you out. The next time you sign in, Compass starts from the beginning.
      </p>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={busy}
        className={`${CARD_BUTTON_CLASS} mt-4 !text-rose-300`}
      >
        <Trash2 aria-hidden="true" className="h-4 w-4" />
        Delete everything
      </button>
      {progress ? (
        <p role="status" className="mt-3 text-sm text-neutral-400">
          {progress}
        </p>
      ) : null}

      <ConfirmDialog
        open={open}
        tone="danger"
        title="Delete everything?"
        confirmLabel="Yes, delete it all"
        busy={busy}
        onConfirm={handleConfirm}
        onCancel={() => (busy ? undefined : setOpen(false))}
      >
        <p className="text-sm text-neutral-400">
          Every todo, expense, routine, workout, daily log and Nori chat will be deleted for good.
          This can&apos;t be undone.
        </p>
        <InlineError>{error}</InlineError>
      </ConfirmDialog>
    </Card>
  );
}

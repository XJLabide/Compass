"use client";

import { useEffect, useState } from "react";
import {
  deleteDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  writeBatch,
} from "firebase/firestore";
import { Trash2 } from "lucide-react";
import clsx from "clsx";

import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { useActiveDay } from "@/lib/day/ActiveDayProvider";
import {
  noriMessagePath,
  noriMessagesPath,
  noriThreadPath,
  noriThreadsPath,
} from "@/lib/db/paths";
import type { NoriThread } from "@/lib/db/types";
import { getFirebaseDb } from "@/lib/firebase";
import { dayName } from "@/lib/today/dates";
import { computeLocalDate } from "@/lib/workout/scheduling";

interface ThreadRow {
  id: string;
  data: NoriThread;
}

/** The user's chats with Nori, newest first. Tap one to open it. */
export default function ThreadList({
  uid,
  activeThreadId,
  onSelect,
  onActiveDeleted,
}: {
  uid: string;
  activeThreadId: string;
  onSelect: (threadId: string) => void;
  /** Gets the newest chat left, or null when that was the only one. */
  onActiveDeleted: (nextThreadId: string | null) => void;
}) {
  const { actualDate, timezone } = useActiveDay();
  const [threads, setThreads] = useState<ThreadRow[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<ThreadRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);

  useEffect(
    () =>
      onSnapshot(
        query(noriThreadsPath(uid), orderBy("lastMessageAt", "desc")),
        (snap) => {
          setThreads(snap.docs.map((doc) => ({ id: doc.id, data: doc.data() })));
          setLoadFailed(false);
        },
        () => setLoadFailed(true),
      ),
    [uid],
  );

  const deleteThread = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    setDeleteFailed(false);
    try {
      const messages = (await getDocs(noriMessagesPath(uid, pendingDelete.id))).docs;
      // A batch holds at most 500 writes. The chat goes last, so one that
      // fails halfway is still listed and can be deleted again.
      for (let start = 0; start < messages.length; start += 400) {
        const batch = writeBatch(getFirebaseDb());
        for (const { id } of messages.slice(start, start + 400)) {
          batch.delete(noriMessagePath(uid, pendingDelete.id, id));
        }
        await batch.commit();
      }
      await deleteDoc(noriThreadPath(uid, pendingDelete.id));
      if (pendingDelete.id === activeThreadId) {
        onActiveDeleted(threads?.find(({ id }) => id !== pendingDelete.id)?.id ?? null);
      }
      setPendingDelete(null);
    } catch {
      setDeleteFailed(true);
    } finally {
      setDeleting(false);
    }
  };

  const lastUsed = ({ lastMessageAt }: NoriThread) => {
    // Missing for a moment after the first message, until the server sets it.
    if (!lastMessageAt) return "Today";
    const date = computeLocalDate(lastMessageAt.toDate(), timezone);
    return date === actualDate ? "Today" : dayName(date, actualDate);
  };

  return (
    <>
      {loadFailed ? (
        <p role="alert" className="py-2 text-sm text-rose-300">
          Your chats couldn&apos;t load. Reload the page to try again.
        </p>
      ) : threads === null ? (
        <p role="status" className="py-2 text-sm text-neutral-400">
          Loading your chats...
        </p>
      ) : threads.length === 0 ? (
        <p className="py-2 text-sm text-neutral-400">
          Your chats will be listed here after the first message.
        </p>
      ) : (
        <ul className="space-y-1">
          {threads.map((thread) => {
            const title = thread.data.title || "New chat";
            const isActive = thread.id === activeThreadId;
            return (
              <li key={thread.id} className="flex items-center gap-1">
                <button
                  type="button"
                  aria-current={isActive || undefined}
                  onClick={() => onSelect(thread.id)}
                  className={clsx(
                    "min-h-14 min-w-0 flex-1 rounded-lg px-3 py-2 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white",
                    isActive ? "bg-[#2a2a2e]" : "hover:bg-[#242427]",
                  )}
                >
                  <span className="block truncate text-sm text-neutral-100">{title}</span>
                  <span className="block text-sm text-neutral-400">
                    {lastUsed(thread.data)}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={`Delete chat: ${title}`}
                  onClick={() => {
                    setDeleteFailed(false);
                    setPendingDelete(thread);
                  }}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-neutral-400 transition-colors hover:bg-white/10 hover:text-rose-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
                >
                  <Trash2 aria-hidden="true" className="h-4 w-4" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <ConfirmDialog
        open={pendingDelete !== null}
        tone="danger"
        title="Delete this chat?"
        description={
          deleteFailed
            ? "The chat couldn't be deleted. Check your connection and try again."
            : "The conversation and all its messages will be removed. This can't be undone."
        }
        confirmLabel="Delete"
        busy={deleting}
        onConfirm={() => void deleteThread()}
        onCancel={() => setPendingDelete(null)}
      />
    </>
  );
}

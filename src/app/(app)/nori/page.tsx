"use client";

import { useCallback, useEffect, useState } from "react";
import { History, SquarePen } from "lucide-react";

import NoriChat, { DEFAULT_THREAD_ID } from "@/components/nori/NoriChat";
import ThreadList from "@/components/nori/ThreadList";
import Card from "@/components/ui/Card";
import PageDialog, { PageDialogBody } from "@/components/ui/PageDialog";
import PageHeader from "@/components/ui/PageHeader";
import { useUserData } from "@/lib/data/UserDataProvider";
import { SOLID_BUTTON_CLASS } from "@/lib/ui/heroStyles";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "compass.nori.activeThread";

function newThreadId(): string {
  return typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `thread_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * `/nori`: one chat at a time, with the others in a sheet on phones and beside
 * it on wider screens. The open chat is remembered on this device.
 */
export default function NoriPage() {
  const { uid } = useUserData();
  const [threadId, setThreadId] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);

  useEffect(() => {
    setThreadId(window.localStorage.getItem(STORAGE_KEY) ?? DEFAULT_THREAD_ID);
  }, []);

  const openThread = useCallback((id: string) => {
    window.localStorage.setItem(STORAGE_KEY, id);
    setThreadId(id);
    setChoosing(false);
  }, []);

  if (!uid || !threadId) return null;

  const threads = (
    <ThreadList
      uid={uid}
      activeThreadId={threadId}
      onSelect={openThread}
      onActiveDeleted={(next) => openThread(next ?? newThreadId())}
    />
  );

  return (
    // Fills the space between the page's own top and bottom padding, so the
    // message box starts at the bottom even in a new chat.
    <section className="flex min-h-[calc(100dvh-max(3.5rem,calc(env(safe-area-inset-top)+0.875rem))-5rem-env(safe-area-inset-bottom))] flex-col gap-4 md:min-h-[calc(100dvh-4.75rem)]">
      <PageHeader title="Nori">
        <button
          type="button"
          aria-label="Chats"
          onClick={() => setChoosing(true)}
          className={cn(SOLID_BUTTON_CLASS, "w-11 px-0 lg:hidden")}
        >
          <History aria-hidden="true" className="h-5 w-5" />
        </button>
        <button
          type="button"
          aria-label="New chat"
          onClick={() => openThread(newThreadId())}
          className={cn(SOLID_BUTTON_CLASS, "w-11 px-0 sm:w-auto sm:px-5")}
        >
          <SquarePen aria-hidden="true" className="h-5 w-5 sm:h-4 sm:w-4" />
          <span className="hidden sm:inline">New chat</span>
        </button>
      </PageHeader>

      <div className="flex flex-1 gap-3">
        <div className="flex min-w-0 flex-1 flex-col">
          {/* A fresh chat per thread, so a reply never lands in another one. */}
          <NoriChat key={threadId} threadId={threadId} />
        </div>
        <aside className="sticky top-7 hidden max-h-[calc(100dvh-7rem)] w-72 shrink-0 self-start overflow-y-auto lg:block">
          <Card id="nori-chats" title="Chats">
            {threads}
          </Card>
        </aside>
      </div>

      <PageDialog
        open={choosing}
        onOpenChange={setChoosing}
        title="Chats"
        description="Open one to carry on where you left off."
      >
        <PageDialogBody>{threads}</PageDialogBody>
      </PageDialog>
    </section>
  );
}

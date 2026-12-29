"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  addDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { ArrowUp, CheckCircle2, X } from "lucide-react";

import Block, { BLOCK_STATEMENT_CLASS } from "@/components/ui/Block";
import { CardSkeleton } from "@/components/ui/Card";
import { FIELD_CLASS } from "@/components/ui/Field";
import { useUserData } from "@/lib/data/UserDataProvider";
import { useActiveDay } from "@/lib/day/ActiveDayProvider";
import {
  noriMessagesPath,
  noriThreadPath,
} from "@/lib/db/paths";
import type {
  NoriMessage,
  NoriToolCall,
} from "@/lib/db/types";
import { getFirebaseDb } from "@/lib/firebase";
import { executeTool, type ToolContext } from "@/lib/nori/executor";
import { findTool } from "@/lib/nori/tools";
import {
  statusForTool,
  STATUS_THINKING,
} from "@/lib/nori/statusLabels";
import NoriMarkdown from "@/components/nori/NoriMarkdown";
import { waitForWriteAcknowledgement } from "@/lib/db/writeAck";
import { formatSchedule } from "@/lib/routines/helpers";
import {
  CARD_BUTTON_CLASS,
  QUIET_BUTTON_CLASS,
  SOLID_BUTTON_CLASS,
  SUBMIT_BUTTON_CLASS,
} from "@/lib/ui/heroStyles";
import { useKeyboardInset } from "@/lib/ui/useKeyboardInset";
import { cn } from "@/lib/utils";

export const DEFAULT_THREAD_ID = "default";

interface UiToolCall extends NoriToolCall {}

interface UiMessage {
  id: string;
  role: "user" | "assistant" | "tool";
  content: string;
  toolCalls?: UiToolCall[];
  toolCallId?: string;
  createdAtMs?: number;
}

interface OpenAIMessage {
  role: "user" | "assistant" | "tool" | "system";
  content: string;
  tool_calls?: Array<{
    id: string;
    type: "function";
    function: { name: string; arguments: string };
  }>;
  tool_call_id?: string;
}

interface StreamingState {
  content: string;
  toolCalls: Map<number, { id: string; name: string; arguments: string }>;
  status: string;
}

/** Short label for something Nori looked up. */
const READ_LABEL: Record<string, string> = {
  list_todos: "Read your todos",
  list_routines: "Read your routines",
  list_expenses: "Read your expenses",
  get_check_in: "Read your daily log",
  list_recent_workouts: "Read your workouts",
  summary: "Read your summary",
};
function readLabel(name: string): string {
  return READ_LABEL[name] ?? `Read ${name.replace(/_/g, " ")}`;
}

/**
 * Single-thread chat with Nori. Consumes the SSE stream from /api/nori,
 * appends content deltas to a live assistant bubble, and surfaces a status
 * pill ("Thinking…" → "Reading expenses…" → result). Markdown rendering
 * via react-markdown.
 */
export default function NoriChat({ threadId }: { threadId: string }) {
  const { uid, effectiveProfile } = useUserData();
  const { activeDate: today } = useActiveDay();
  const tz = effectiveProfile?.timezone ?? "UTC";
  const currency = effectiveProfile?.currency ?? "USD";
  const unitImperial = effectiveProfile?.unitSystem !== "metric";

  const toolCtx = useMemo<ToolContext | null>(
    () =>
      uid
        ? {
            uid,
            db: getFirebaseDb(),
            timezone: tz,
            activeDate: today,
            unitImperial,
            currency,
          }
        : null,
    [uid, tz, today, unitImperial, currency],
  );

  const [messages, setMessages] = useState<UiMessage[] | null>(null);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState<StreamingState | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const keyboardInset = useKeyboardInset(true);

  // Subscribe to thread messages
  useEffect(() => {
    if (!uid) return;
    const unsub = onSnapshot(
      query(
        noriMessagesPath(uid, threadId),
        orderBy("createdAt", "asc"),
      ),
      (snap) => {
        setMessages(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              role: data.role,
              content: data.content,
              toolCalls: data.toolCalls,
              toolCallId: data.toolCallId,
              createdAtMs:
                (data.createdAt as unknown as { toMillis?: () => number })
                  ?.toMillis?.() ?? Date.now(),
            };
          }),
        );
      },
      (err) => setError(err.message),
    );
    return () => unsub();
  }, [uid, threadId]);

  // Follow the newest message, unless the user has scrolled up to read.
  const endRef = useRef<HTMLDivElement>(null);
  const isFollowing = useRef(true);
  useEffect(() => {
    let height = 0;
    const onScroll = () => {
      const end = endRef.current;
      if (!end) return;
      const { offsetHeight } = end.parentElement!;
      const isAtEnd = end.getBoundingClientRect().bottom <= window.innerHeight + 80;
      // A message being added or replaced also moves the page. Only a scroll
      // that leaves the height alone is the user's.
      if (isAtEnd || offsetHeight === height) isFollowing.current = isAtEnd;
      height = offsetHeight;
    };
    // The body scrolls, not the window, so listen on the way down.
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => document.removeEventListener("scroll", onScroll, { capture: true });
  }, []);
  useEffect(() => {
    if (!messages?.length || !isFollowing.current) return;
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, streaming, status, error, keyboardInset]);

  // The message box grows with what is typed, up to about five lines.
  useEffect(() => {
    const field = inputRef.current;
    if (!field) return;
    field.style.height = "auto";
    field.style.height = `${Math.min(field.scrollHeight, 144)}px`;
  }, [input]);

  // -------------------------------------------------------------------------
  // Run a turn: stream from /api/nori, persist, auto-run reads.
  // -------------------------------------------------------------------------
  const runTurn = useCallback(
    async (history: UiMessage[]) => {
      if (!uid) return;
      setError(null);
      setStatus(STATUS_THINKING);
      const stream: StreamingState = {
        content: "",
        toolCalls: new Map(),
        status: STATUS_THINKING,
      };
      setStreaming(stream);

      try {
        const payload = {
          messages: history.map(messageToOpenAI),
          context: {
            displayName: effectiveProfile?.displayName ?? "",
            unitSystem: effectiveProfile?.unitSystem ?? "imperial",
            currency,
            timezone: tz,
            today,
          },
        };
        const res = await fetch("/api/nori", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!res.ok || !res.body) {
          // The cause is for whoever runs the app, not for the chat.
          console.error("Nori failed:", res.status, await res.text().catch(() => ""));
          throw new Error(`HTTP ${res.status}`);
        }

        await consumeStream(res.body, (delta) => {
          if (delta.contentDelta) {
            stream.content += delta.contentDelta;
            if (stream.status === STATUS_THINKING) {
              stream.status = "";
              setStatus(null);
            }
            setStreaming({ ...stream, toolCalls: new Map(stream.toolCalls) });
          }
          if (delta.toolCallDelta) {
            const idx = delta.toolCallDelta.index;
            const existing = stream.toolCalls.get(idx) ?? {
              id: "",
              name: "",
              arguments: "",
            };
            if (delta.toolCallDelta.id) existing.id = delta.toolCallDelta.id;
            if (delta.toolCallDelta.name)
              existing.name = delta.toolCallDelta.name;
            if (delta.toolCallDelta.argumentsDelta)
              existing.arguments += delta.toolCallDelta.argumentsDelta;
            stream.toolCalls.set(idx, existing);
            if (existing.name) {
              stream.status = statusForTool(existing.name);
              setStatus(stream.status);
            }
            setStreaming({ ...stream, toolCalls: new Map(stream.toolCalls) });
          }
        });

        const finalToolCalls: UiToolCall[] = Array.from(
          stream.toolCalls.values(),
        )
          .filter((tc) => tc.name)
          .map((tc) => {
            const isWrite = Boolean(findTool(tc.name)?.isWrite);
            // For reads, mark confirmed=true so the executor auto-runs them.
            // For writes, OMIT the confirmed field entirely — `false` means
            // explicit user decline, and `undefined` (missing) means pending.
            // Firestore rejects undefined values so we build conditionally.
            const base: UiToolCall = {
              id: tc.id || `call_${Math.random().toString(36).slice(2)}`,
              name: tc.name,
              arguments: tc.arguments || "{}",
              executed: false,
            };
            if (!isWrite) base.confirmed = true;
            return base;
          });

        const assistantDoc: Record<string, unknown> = {
          threadId,
          role: "assistant",
          content: stream.content,
          createdAt: serverTimestamp(),
        };
        if (finalToolCalls.length > 0)
          assistantDoc.toolCalls = finalToolCalls;
        // The saved message shows at once, so the live copy must go first.
        setStreaming({ content: "", toolCalls: new Map(), status: "" });
        await addDoc(
          noriMessagesPath(uid, threadId),
          assistantDoc as unknown as NoriMessage,
        );
        // Use the most recent USER message for the thread title — never a
        // tool-result JSON (which would otherwise become the title on the
        // follow-up turn after a tool fires).
        const lastUserMsg = [...history].reverse().find(
          (m) => m.role === "user",
        );
        await touchThread(uid, threadId, lastUserMsg);

        if (finalToolCalls.length > 0 && toolCtx) {
          for (const tc of finalToolCalls) {
            if (tc.confirmed) {
              setStatus(statusForTool(tc.name));
              await executeAndPersist(uid, threadId, toolCtx, tc);
            }
          }
        }
      } catch {
        setError("Nori couldn't answer. Check your connection and try again.");
      } finally {
        setStreaming(null);
        setStatus(null);
      }
    },
    [uid, threadId, tz, today, currency, effectiveProfile, toolCtx],
  );

  // Follow-up turn after a tool result lands. A lookup lands while its own turn
  // is still finishing, so this also runs when that turn ends, and once per
  // result, so a failed turn is not repeated without being asked to.
  const isStreaming = streaming !== null;
  const answeredResultId = useRef<string | null>(null);
  useEffect(() => {
    if (!messages || messages.length === 0 || isStreaming) return;
    const last = messages[messages.length - 1];
    if (last.role !== "tool" || answeredResultId.current === last.id) return;
    answeredResultId.current = last.id;
    void runTurn(messages);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages?.length, isStreaming]);

  const handleSubmit = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      const text = input.trim();
      if (!text || !uid || streaming) return;
      setInput("");
      isFollowing.current = true;
      // Offline, the message is kept on this device and the answer fails below.
      await waitForWriteAcknowledgement(
        addDoc(noriMessagesPath(uid, threadId), {
          threadId,
          role: "user",
          content: text,
          createdAt: serverTimestamp(),
        } as unknown as NoriMessage),
      );
      const next: UiMessage = { id: "pending", role: "user", content: text };
      await runTurn([...(messages ?? []), next]);
    },
    [input, uid, threadId, streaming, messages, runTurn],
  );

  const handleConfirm = useCallback(
    async (msgId: string, call: UiToolCall, accept: boolean) => {
      if (!uid || !toolCtx) return;
      const msgRef = doc(noriMessagesPath(uid, threadId), msgId);
      const baseCalls =
        messages?.find((m) => m.id === msgId)?.toolCalls ?? [];

      // Optimistic write: mark the confirm/decline decision before we run.
      // This makes the UI flip immediately and prevents a double-tap from
      // re-triggering the action.
      await setDoc(
        msgRef,
        {
          toolCalls: baseCalls.map((c) =>
            c.id === call.id ? { ...c, confirmed: accept } : c,
          ),
        },
        { merge: true },
      );

      if (accept) {
        setStatus(statusForTool(call.name));
        await executeAndPersist(uid, threadId, toolCtx, {
          ...call,
          confirmed: true,
        });
        // Flip executed:true on the assistant message's tool call so the
        // state on disk reflects that the action actually ran.
        await setDoc(
          msgRef,
          {
            toolCalls: baseCalls.map((c) =>
              c.id === call.id
                ? { ...c, confirmed: true, executed: true }
                : c,
            ),
          },
          { merge: true },
        );
        setStatus(null);
      } else {
        await addDoc(noriMessagesPath(uid, threadId), {
          threadId,
          role: "tool",
          content: JSON.stringify({ ok: false, error: "User declined." }),
          toolCallId: call.id,
          createdAt: serverTimestamp(),
        } as unknown as NoriMessage);
      }
    },
    [uid, threadId, toolCtx, messages],
  );

  const isEmpty = messages?.length === 0 && !streaming;
  /** The last message still needs an answer, so asking again makes sense. */
  const canRetry = messages !== null && messages.at(-1)?.role !== "assistant";

  return (
    <>
      <div role="log" aria-label="Conversation" className="flex-1 space-y-5 pb-4">
        {messages === null ? (
          error ? null : (
            <div role="status">
              <span className="sr-only">Loading the conversation</span>
              <CardSkeleton />
            </div>
          )
        ) : isEmpty ? (
          <EmptyHints
            onPick={(text) => {
              setInput(text);
              inputRef.current?.focus();
            }}
          />
        ) : (
          <>
            {messages.map((m) => (
              <MessageBubble
                key={m.id}
                m={m}
                onConfirm={(call, accept) => handleConfirm(m.id, call, accept)}
              />
            ))}
            {streaming && (streaming.content || streaming.toolCalls.size > 0) ? (
              <StreamingBubble streaming={streaming} />
            ) : null}
          </>
        )}

        {status ? <StatusPill text={status} /> : null}

        {error ? (
          <div role="alert" className="space-y-3 text-sm text-rose-300">
            <p>{error}</p>
            {canRetry ? (
              <button
                type="button"
                onClick={() => void runTurn(messages)}
                className={SOLID_BUTTON_CLASS}
              >
                Try again
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Above the 56px tab bar on phones, or the keyboard while it is open. */}
      <form
        onSubmit={handleSubmit}
        style={
          keyboardInset > 0
            ? { bottom: keyboardInset }
            : undefined
        }
        className="sticky bottom-[calc(env(safe-area-inset-bottom)+3.5rem)] z-20 -mx-3 bg-bg px-3 py-2 md:bottom-0 md:mx-0 md:pl-0 md:pr-16 md:pb-4 lg:pr-0"
      >
        <div className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void handleSubmit(e as unknown as FormEvent);
              }
            }}
            aria-label="Message Nori"
            placeholder="Ask Nori about your day"
            rows={1}
            // React's types only know this for inputs.
            {...{ enterKeyHint: "send" }}
            className={cn(
              FIELD_CLASS,
              "min-h-12 flex-1 resize-none rounded-3xl px-4 py-3",
            )}
          />
          <button
            type="submit"
            disabled={Boolean(streaming) || !input.trim()}
            aria-label="Send"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#63d3ed] text-[#001821] transition-colors hover:bg-[#52c5df] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-60"
          >
            <ArrowUp aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>
      </form>
      {/* As tall as the keyboard, so the last message can be read above it. */}
      <div
        ref={endRef}
        aria-hidden="true"
        style={{ height: keyboardInset }}
        className="scroll-mb-40"
      />
    </>
  );
}

// ---------------------------------------------------------------------------
function MessageBubble({
  m,
  onConfirm,
}: {
  m: UiMessage;
  onConfirm: (call: UiToolCall, accept: boolean) => void;
}) {
  if (m.role === "tool") return null;
  if (m.role === "user") {
    return (
      <p className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-2xl bg-[#2a2a2e] px-4 py-2.5 text-base leading-relaxed text-neutral-100 md:text-sm">
        {m.content}
      </p>
    );
  }
  return (
    <div className="max-w-2xl space-y-3 break-words">
      {m.content ? <NoriMarkdown>{m.content}</NoriMarkdown> : null}
      {m.toolCalls?.map((call) => (
        <ToolCallCard
          key={call.id}
          call={call}
          onConfirm={(accept) => onConfirm(call, accept)}
        />
      ))}
    </div>
  );
}

function StreamingBubble({ streaming }: { streaming: StreamingState }) {
  return (
    <div className="max-w-2xl space-y-3 break-words">
      {streaming.content ? <NoriMarkdown>{streaming.content}</NoriMarkdown> : null}
    </div>
  );
}

function StatusPill({ text }: { text: string }) {
  if (!text) return null;
  return (
    <div role="status" className="flex items-center gap-2 text-sm text-neutral-400">
      <span aria-hidden="true" className="relative flex h-2 w-2">
        <span className="absolute inline-flex h-full w-full rounded-full bg-accent/60 motion-safe:animate-ping" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-accent" />
      </span>
      <span>{text}</span>
    </div>
  );
}

/** "dueDate" or "due_date" as "Due date". */
function fieldLabel(key: string): string {
  const words = key.replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function fieldValue(key: string, value: unknown): string {
  if (key === "weekdays" && Array.isArray(value)) return formatSchedule(value as number[]);
  if (Array.isArray(value)) return value.map(String).join(", ");
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

function ToolCallCard({
  call,
  onConfirm,
}: {
  call: UiToolCall;
  onConfirm: (accept: boolean) => void;
}) {
  const headingId = useId();
  const def = findTool(call.name);
  const label = def?.confirmLabel ?? fieldLabel(call.name);

  if (!def?.isWrite) {
    return <p className="text-sm text-neutral-400">{readLabel(call.name)}</p>;
  }

  // Terminal "Done" state. `confirmed === true` is enough — once the user
  // confirms a write, the tool runs and we never want to re-show the card
  // (even if `executed` wasn't flipped). `executed === true` is the legacy
  // flag, kept for backwards compatibility.
  if (call.executed || call.confirmed === true) {
    return (
      <p className="flex items-center gap-2 text-sm text-emerald-300">
        <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0" />
        Done: {label}
      </p>
    );
  }
  if (call.confirmed === false) {
    return (
      <p className="flex items-center gap-2 text-sm text-neutral-400">
        <X aria-hidden="true" className="h-4 w-4 shrink-0" />
        Skipped: {label}
      </p>
    );
  }

  const args = (() => {
    try {
      return JSON.parse(call.arguments) as Record<string, unknown>;
    } catch {
      return {};
    }
  })();
  return (
    <section aria-labelledby={headingId} className="rounded-2xl bg-[#18181a] p-4">
      <h2 id={headingId} className="text-base font-semibold text-white">
        {label}?
      </h2>
      <dl className="mt-2 divide-y divide-white/10 text-sm">
        {Object.entries(args).map(([key, value]) => (
          <div key={key} className="flex justify-between gap-4 py-2">
            <dt className="shrink-0 text-neutral-400">{fieldLabel(key)}</dt>
            <dd className="min-w-0 break-words text-right text-neutral-100">
              {fieldValue(key, value)}
            </dd>
          </div>
        ))}
      </dl>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => onConfirm(true)}
          className={`${SUBMIT_BUTTON_CLASS} flex-1`}
        >
          Confirm
        </button>
        <button type="button" onClick={() => onConfirm(false)} className={CARD_BUTTON_CLASS}>
          Skip
        </button>
      </div>
    </section>
  );
}

/** Only what Nori has a tool for. */
const HINTS = [
  "What's on my plate today?",
  "Sum up my week",
  "What did I spend on food this week?",
  "Log 150 for lunch",
  "Add a todo: book dentist",
  "Did I log anything yesterday?",
];

function EmptyHints({ onPick }: { onPick: (text: string) => void }) {
  return (
    <Block labelledBy="nori-start-heading">
      <h2 id="nori-start-heading" className={BLOCK_STATEMENT_CLASS}>
        What do you want to know?
      </h2>
      <p className="mt-2 text-sm text-[#c1d2da]">
        Ask about your day, or have something logged. You confirm every change.
      </p>
      <ul className="mt-5 flex flex-wrap gap-2">
        {HINTS.map((hint) => (
          <li key={hint}>
            <button type="button" onClick={() => onPick(hint)} className={QUIET_BUTTON_CLASS}>
              {hint}
            </button>
          </li>
        ))}
      </ul>
    </Block>
  );
}

// ---------------------------------------------------------------------------
// SSE stream parsing
// ---------------------------------------------------------------------------
interface DeltaEvent {
  contentDelta?: string;
  toolCallDelta?: {
    index: number;
    id?: string;
    name?: string;
    argumentsDelta?: string;
  };
}

async function consumeStream(
  body: ReadableStream<Uint8Array>,
  onDelta: (d: DeltaEvent) => void,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buffer.indexOf("\n\n")) !== -1) {
      const raw = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 2);
      if (!raw) continue;
      const dataLine = raw
        .split("\n")
        .find((l) => l.startsWith("data:"))
        ?.slice(5)
        .trim();
      if (!dataLine) continue;
      if (dataLine === "[DONE]") return;
      let parsed: {
        choices?: Array<{
          delta?: {
            content?: string;
            tool_calls?: Array<{
              index?: number;
              id?: string;
              function?: { name?: string; arguments?: string };
            }>;
          };
        }>;
      };
      try {
        parsed = JSON.parse(dataLine);
      } catch {
        continue;
      }
      const delta = parsed.choices?.[0]?.delta;
      if (!delta) continue;
      if (typeof delta.content === "string" && delta.content.length > 0) {
        onDelta({ contentDelta: delta.content });
      }
      if (Array.isArray(delta.tool_calls)) {
        for (const tc of delta.tool_calls) {
          const fn = tc.function ?? {};
          onDelta({
            toolCallDelta: {
              index: tc.index ?? 0,
              id: tc.id,
              name: fn.name,
              argumentsDelta: fn.arguments,
            },
          });
        }
      }
    }
  }
}

function messageToOpenAI(m: UiMessage): OpenAIMessage {
  const base: OpenAIMessage = { role: m.role, content: m.content ?? "" };
  if (m.role === "assistant" && m.toolCalls && m.toolCalls.length > 0) {
    base.tool_calls = m.toolCalls.map((c) => ({
      id: c.id,
      type: "function" as const,
      function: { name: c.name, arguments: c.arguments },
    }));
  }
  if (m.role === "tool" && m.toolCallId) {
    base.tool_call_id = m.toolCallId;
  }
  return base;
}

async function touchThread(
  uid: string,
  threadId: string,
  recentUserMessage: UiMessage | undefined,
) {
  try {
    // Always bump lastMessageAt + ensure createdAt is set on first write.
    const patch: Record<string, unknown> = {
      lastMessageAt: serverTimestamp(),
      createdAt: serverTimestamp(),
    };
    // Title comes from the most recent user message. If none yet (shouldn't
    // happen in practice, but guard for follow-up-only turns), leave the
    // existing title alone.
    if (recentUserMessage?.content) {
      patch.title =
        recentUserMessage.content.slice(0, 80) || "Chat with Nori";
    }
    await setDoc(noriThreadPath(uid, threadId), patch, { merge: true });
  } catch {
    /* best-effort */
  }
}

async function executeAndPersist(
  uid: string,
  threadId: string,
  ctx: ToolContext,
  call: UiToolCall,
) {
  const result = await executeTool(ctx, {
    name: call.name,
    arguments: call.arguments,
    confirmed: call.confirmed === true,
  });
  await addDoc(noriMessagesPath(uid, threadId), {
    threadId,
    role: "tool",
    content: result,
    toolCallId: call.id,
    createdAt: serverTimestamp(),
  } as unknown as NoriMessage);
}

"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, ChevronDown, Clipboard } from "lucide-react";

import { InlineError } from "@/components/ui/Card";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { getFirebaseAuth } from "@/lib/firebase";
import { CARD_BUTTON_CLASS, SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";

type ConduitStatus = {
  status: "connected" | "disconnected";
  hasToken: boolean;
  credentialCreatedAt: string | null;
  connectedAt: string | null;
  lastTestConnectionAt: string | null;
  lastReceivedAt: string | null;
  lastImportedAt: string | null;
  lastSyncError: string | null;
  lastAcceptedCount: number;
  lastDedupedCount: number;
  lastDeletedCount: number;
  lastSkippedWorkoutSources: Array<{ name: string; bundleId: string; productType: string }>;
};

type ApiError = { error?: string };

const WEBHOOK_PATH = "/api/fitness/conduit";
const PUBLIC_APP_ORIGIN = "https://compasstracker.vercel.app";

function formatTime(value: string | null) {
  if (!value) return "Never received";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Never received";
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function getWebhookUrl() {
  if (typeof window === "undefined") return PUBLIC_APP_ORIGIN + WEBHOOK_PATH;
  const hostname = window.location.hostname;
  const base = hostname === "localhost" || hostname === "127.0.0.1"
    ? PUBLIC_APP_ORIGIN
    : window.location.origin;
  return new URL(WEBHOOK_PATH, base).toString();
}

async function conduitRequest<T>(method = "GET"): Promise<T> {
  const user = getFirebaseAuth().currentUser;
  if (!user) throw new Error("Sign in to manage the Conduit connection.");
  const idToken = await user.getIdToken();
  const response = await fetch("/api/fitness/conduit/token", {
    method,
    headers: { Authorization: "Bearer " + idToken, "Content-Type": "application/json" },
    cache: "no-store",
  });
  const body = (await response.json().catch(() => ({}))) as T & ApiError;
  if (!response.ok) throw new Error(body.error ?? "Could not update the Conduit connection.");
  return body;
}

async function copyText(value: string) {
  await navigator.clipboard.writeText(value);
}

export default function ConduitHealthIntegrationSection() {
  const [status, setStatus] = useState<ConduitStatus | null>(null);
  const [oneTimeToken, setOneTimeToken] = useState("");
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [confirming, setConfirming] = useState<"replace" | "revoke" | null>(null);
  const [copied, setCopied] = useState<"endpoint" | "token" | null>(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await conduitRequest<{ status: ConduitStatus }>();
      setStatus(result.status);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load Conduit status.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadStatus(); }, [loadStatus]);

  const createToken = async () => {
    setWorking(true);
    setError("");
    setMessage("");
    setOneTimeToken("");
    try {
      const result = await conduitRequest<{ token: string }>("POST");
      setOneTimeToken(result.token);
      setMessage("Token created. Copy it into Conduit now. Compass can't show it again once you leave this tab.");
      await loadStatus();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create the token.");
    } finally {
      setWorking(false);
    }
  };

  const revokeToken = async () => {
    setWorking(true);
    setError("");
    setMessage("");
    setOneTimeToken("");
    try {
      await conduitRequest("DELETE");
      setMessage("Conduit token revoked.");
      await loadStatus();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not revoke the token.");
    } finally {
      setWorking(false);
    }
  };

  const copy = async (kind: "endpoint" | "token", value: string) => {
    setError("");
    try {
      await copyText(value);
      setCopied(kind);
      window.setTimeout(() => setCopied(null), 1600);
    } catch {
      setError("Copy was blocked by the browser. Select and copy the text manually.");
    }
  };

  const webhookUrl = getWebhookUrl();

  const copyButton = (kind: "endpoint" | "token", value: string, name: string) => (
    <button
      type="button"
      aria-label={copied === kind ? `${name} copied` : `Copy ${name}`}
      onClick={() => void copy(kind, value)}
      className={CARD_BUTTON_CLASS}
    >
      {copied === kind ? (
        <Check aria-hidden="true" className="h-4 w-4" />
      ) : (
        <Clipboard aria-hidden="true" className="h-4 w-4" />
      )}
      {copied === kind ? "Copied" : "Copy"}
    </button>
  );
  const hasToken = Boolean(status?.hasToken);

  return (
    <div className="space-y-4 text-sm text-neutral-400">
      <p>
        Brings in Apple Watch workouts, steps, heart rate, energy and sleep, through the Conduit
        app on your iPhone. Only you can see them.
      </p>

      <div>
        <p className="font-medium text-neutral-100">
          {loading
            ? "Checking the connection..."
            : hasToken
              ? "Your token is active"
              : "No token yet"}
        </p>
        <p className="break-words">
          {status?.hasToken
            ? `Created ${formatTime(status.credentialCreatedAt)}. Last delivery: ${formatTime(status.lastReceivedAt)}.`
            : "Create a private token for Conduit. It is shown once."}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => (hasToken ? setConfirming("replace") : void createToken())}
            disabled={loading || working}
            className={hasToken ? CARD_BUTTON_CLASS : SUBMIT_BUTTON_CLASS}
          >
            {working ? "Working..." : hasToken ? "Replace token" : "Create token"}
          </button>
          {hasToken ? (
            <button
              type="button"
              onClick={() => setConfirming("revoke")}
              disabled={working}
              aria-label="Revoke Conduit token"
              className={CARD_BUTTON_CLASS}
            >
              Revoke
            </button>
          ) : null}
        </div>
      </div>

      {oneTimeToken ? (
        <div className="rounded-xl bg-[#242427] p-3">
          <div className="flex items-center justify-between gap-3">
            <p className="font-medium text-neutral-100">Your new token</p>
            {copyButton("token", oneTimeToken, "token")}
          </div>
          <code className="mt-2 block select-all break-all text-neutral-100">{oneTimeToken}</code>
        </div>
      ) : null}
      {message ? (
        <p role="status" className="text-emerald-300">
          {message}
        </p>
      ) : null}
      <InlineError>{error}</InlineError>
      <InlineError>{status?.lastSyncError}</InlineError>

      <div>
        <div className="flex items-center justify-between gap-3">
          <p className="font-medium text-neutral-100">Webhook URL</p>
          {copyButton("endpoint", webhookUrl, "webhook URL")}
        </div>
        <code className="mt-1 block break-all text-neutral-300">{webhookUrl}</code>
      </div>

      <details className="group">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-lg font-medium text-neutral-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
          How to set it up
          <ChevronDown
            aria-hidden="true"
            className="h-4 w-4 shrink-0 text-neutral-400 transition-transform group-open:rotate-180"
          />
        </summary>
        <div className="space-y-3 pb-1">
          <p>
            In Conduit, set the webhook URL above and paste the token in its Bearer token field.
            Turn on Workouts, Steps, Heart Rate, Resting Heart Rate, Active Energy Burned, Basal
            Energy Burned and Sleep Analysis. Leave Workout Routes off unless you want GPS routes.
          </p>
          <p>
            Deliveries in the background can be late. Conduit&apos;s Test Connection checks the
            setup, and its Shortcuts action sends right away.
          </p>
          <p>
            Compass imports from the moment the token is created, not earlier history. Steps and
            energy come from the Watch first, then the iPhone, so they aren&apos;t counted twice.
          </p>
          <p>
            Apple doesn&apos;t share its Sleep Score with other apps, so it can&apos;t be imported.
            Anything else Conduit sends is ignored.
          </p>
        </div>
      </details>

      {status?.lastReceivedAt ? (
        <p>
          The last delivery added {status.lastAcceptedCount}, skipped {status.lastDedupedCount}{" "}
          already here and removed {status.lastDeletedCount} health records
          {status.lastImportedAt ? `. Last import: ${formatTime(status.lastImportedAt)}` : ""}.
        </p>
      ) : null}
      {status?.lastTestConnectionAt ? (
        <p role="status">Conduit&apos;s test worked on {formatTime(status.lastTestConnectionAt)}.</p>
      ) : null}
      {status?.lastSkippedWorkoutSources.length ? (
        <p className="break-words">
          Workouts skipped because they aren&apos;t from an Apple Watch:{" "}
          {status.lastSkippedWorkoutSources
            .map((source) =>
              [source.name, source.productType, source.bundleId].filter(Boolean).join(", "),
            )
            .join("; ")}
        </p>
      ) : null}

      <ConfirmDialog
        open={confirming !== null}
        tone="danger"
        title={confirming === "revoke" ? "Revoke the token?" : "Replace the token?"}
        description={
          confirming === "revoke"
            ? "Health data stops coming in until you create a new token and save it in Conduit."
            : "The token saved in Conduit stops working at once. Paste the new one there to keep health data coming in."
        }
        confirmLabel={confirming === "revoke" ? "Revoke" : "Replace"}
        onConfirm={() => {
          if (confirming === "revoke") void revokeToken();
          else void createToken();
          setConfirming(null);
        }}
        onCancel={() => setConfirming(null)}
      />
    </div>
  );
}

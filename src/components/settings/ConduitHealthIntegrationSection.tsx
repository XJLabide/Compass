"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Clipboard, RefreshCw, ShieldCheck, Unplug } from "lucide-react";

import { getFirebaseAuth } from "@/lib/firebase";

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
    if (status?.hasToken && !window.confirm("Rotating the token immediately revokes the one currently saved in Conduit. Continue?")) return;
    setWorking(true);
    setError("");
    setMessage("");
    setOneTimeToken("");
    try {
      const result = await conduitRequest<{ token: string }>("POST");
      setOneTimeToken(result.token);
      setMessage("Token created. Copy it into Conduit now; Compass will not show it again after you leave this screen.");
      await loadStatus();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create the token.");
    } finally {
      setWorking(false);
    }
  };

  const revokeToken = async () => {
    if (!window.confirm("Revoke the Conduit token? Conduit deliveries will pause until you create and save a new one.")) return;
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

  return (
    <div className="space-y-4">
      <p className="text-xs leading-5 text-muted">
        Conduit forwards Health data from enabled types; Compass imports workouts, steps, heart rate, active plus resting energy, and Apple Watch sleep duration into your owner-only account, with no analytics or sharing. Other payload types are ignored. Apple’s official Sleep Score is not available through the current HealthKit API, so Compass cannot sync that score even when Conduit has Sleep Analysis access.
      </p>

      <div className="rounded-md border border-border bg-neutral-900/40 p-3">
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs font-medium text-neutral-100">Webhook URL</span>
          <button type="button" onClick={() => void copy("endpoint", webhookUrl)} className="inline-flex h-8 items-center gap-1.5 text-xs font-medium text-orange-300">
            {copied === "endpoint" ? <Check className="h-3.5 w-3.5" /> : <Clipboard className="h-3.5 w-3.5" />}
            {copied === "endpoint" ? "Copied" : "Copy"}
          </button>
        </div>
        <code className="mt-1 block break-all text-xs text-neutral-300">{webhookUrl}</code>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm font-medium text-neutral-100">
            {loading ? "Checking connection…" : status?.hasToken ? "Bearer token is active" : "No Bearer token"}
          </p>
          <p className="mt-1 text-xs leading-5 text-muted">
            {status?.hasToken
              ? "Created " + formatTime(status.credentialCreatedAt) + " · last delivery " + formatTime(status.lastReceivedAt)
              : "Create a private token for this Compass account. The token is shown once and only its hash is stored."}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <button type="button" onClick={() => void createToken()} disabled={loading || working} className="inline-flex h-9 items-center gap-2 rounded-md bg-orange-400 px-3 text-xs font-semibold text-neutral-950 hover:bg-orange-300 disabled:opacity-50">
            <RefreshCw className={"h-3.5 w-3.5 " + (working ? "animate-spin" : "")} />
            {working ? "Working…" : status?.hasToken ? "Rotate token" : "Generate token"}
          </button>
          {status?.hasToken ? (
            <button type="button" onClick={() => void revokeToken()} disabled={working} aria-label="Revoke Conduit token" className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-border text-muted hover:text-neutral-100 disabled:opacity-50">
              <Unplug className="h-4 w-4" />
            </button>
          ) : null}
        </div>
      </div>

      {oneTimeToken ? (
        <div className="rounded-md border border-orange-400/40 bg-orange-400/5 p-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-semibold text-neutral-100">Copy this token into Conduit now</p>
            <button type="button" onClick={() => void copy("token", oneTimeToken)} className="inline-flex h-8 items-center gap-1.5 text-xs font-medium text-orange-300">
              {copied === "token" ? <Check className="h-3.5 w-3.5" /> : <Clipboard className="h-3.5 w-3.5" />}
              {copied === "token" ? "Copied" : "Copy token"}
            </button>
          </div>
          <code className="mt-2 block select-all break-all rounded bg-neutral-950 px-2 py-2 text-xs text-neutral-100">{oneTimeToken}</code>
        </div>
      ) : null}

      <div className="grid gap-3 rounded-md border border-border bg-neutral-900/40 p-3 text-xs leading-5 text-muted sm:grid-cols-2">
        <div>
          <p className="font-medium text-neutral-100">In Conduit</p>
          <p className="mt-1">Set the webhook URL above and paste the generated token in its Bearer token field. Enable Workouts, Steps, Heart Rate, Resting Heart Rate, Active Energy Burned, Basal Energy Burned, and Sleep Analysis; keep Workout Routes off unless you want GPS routes imported.</p>
        </div>
        <div>
          <p className="font-medium text-neutral-100">Delivery timing</p>
          <p className="mt-1">Background delivery can be delayed. Use Conduit’s Test Connection to verify setup and its Shortcuts action for an on-demand delivery. Compass imports from token creation forward; earlier history is ignored. Steps and energy use Watch-first with iPhone fallback to avoid obvious overlap.</p>
        </div>
      </div>

      {status?.lastSyncError ? <p role="alert" className="rounded-md border border-red-500/30 bg-red-500/5 px-3 py-2 text-xs text-red-300">{status.lastSyncError}</p> : null}
      {status?.lastReceivedAt ? (
        <p className="inline-flex items-center gap-1.5 text-xs text-muted"><ShieldCheck className="h-3.5 w-3.5 text-orange-300" /> Last delivery accepted {status.lastAcceptedCount} new, deduplicated {status.lastDedupedCount}, and removed {status.lastDeletedCount} Health records{status.lastImportedAt ? " · last import " + formatTime(status.lastImportedAt) : ""}.</p>
      ) : null}
      {status?.lastTestConnectionAt ? <p role="status" className="text-xs text-muted">Conduit Test Connection succeeded {formatTime(status.lastTestConnectionAt)}.</p> : null}
      {status?.lastSkippedWorkoutSources.length ? (
        <p className="text-xs text-muted">Skipped non-Apple Watch source{status.lastSkippedWorkoutSources.length === 1 ? "" : "s"}: {status.lastSkippedWorkoutSources.map((source) => [source.name, source.productType, source.bundleId].filter(Boolean).join(" · ")).join("; ")}</p>
      ) : null}
      {error ? <p role="alert" className="text-xs text-red-300">{error}</p> : null}
      {message ? <p role="status" className="text-xs text-neutral-300">{message}</p> : null}
      {loading ? <p className="text-xs text-muted">Loading Conduit status…</p> : null}
    </div>
  );
}

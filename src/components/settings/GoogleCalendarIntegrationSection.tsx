"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ExternalLink, RefreshCw } from "lucide-react";
import clsx from "clsx";

import { InlineError } from "@/components/ui/Card";
import CheckRow from "@/components/ui/CheckRow";
import { getFirebaseAuth } from "@/lib/firebase";
import { CARD_BUTTON_CLASS, SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";

type IntegrationStatus = {
  provider?: string;
  status?: "connected" | "disconnected" | "error";
  setupRequired?: boolean;
  setupMessage?: string | null;
  accountEmail?: string | null;
  accountName?: string | null;
  selectedCalendarIds?: string[];
  lastSyncAt?: { seconds?: number } | null;
  lastSyncError?: string | null;
};

type CalendarOption = {
  id: string;
  summary: string;
  primary: boolean;
};

type ApiError = { error?: string };

function describeIntegrationError(err: unknown, fallback: string): string {
  const message = err instanceof Error ? err.message : fallback;
  if (message.includes("Could not load the default credentials")) {
    return "Firebase Admin credentials are missing in production. Add FIREBASE_SERVICE_ACCOUNT_JSON, then redeploy.";
  }
  return message;
}

async function authFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const user = getFirebaseAuth().currentUser;
  if (!user) throw new Error("You need to be signed in.");
  const token = await user.getIdToken();
  const res = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
      Authorization: `Bearer ${token}`,
    },
  });
  const json = (await res.json().catch(() => ({}))) as T & ApiError;
  if (!res.ok) throw new Error(json.error || "Google Calendar request failed.");
  return json;
}

function formatSyncTime(value?: { seconds?: number } | null): string {
  if (!value?.seconds) return "Never synced";
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value.seconds * 1000));
}

export default function GoogleCalendarIntegrationSection({
  connectResult,
}: {
  connectResult: "connected" | "error" | null;
}) {
  const [status, setStatus] = useState<IntegrationStatus | null>(null);
  const [calendars, setCalendars] = useState<CalendarOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const connected = status?.status === "connected" || status?.status === "error";
  const setupRequired = Boolean(status?.setupRequired);
  const selected = useMemo(
    () => new Set(status?.selectedCalendarIds ?? ["primary"]),
    [status?.selectedCalendarIds],
  );

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await authFetch<{ status: IntegrationStatus }>(
        "/api/integrations/google-calendar/status",
      );
      setStatus(data.status);
      if (data.status?.status === "connected" || data.status?.status === "error") {
        const calendarData = await authFetch<{ calendars: CalendarOption[] }>(
          "/api/integrations/google-calendar/calendars",
        );
        setCalendars(calendarData.calendars);
      } else {
        setCalendars([]);
      }
    } catch (err) {
      setError(describeIntegrationError(err, "Failed to load Google Calendar."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const connect = async () => {
    setWorking("connect");
    setError(null);
    try {
      const data = await authFetch<{ authUrl: string }>(
        "/api/integrations/google-calendar/start",
        { method: "POST" },
      );
      window.location.assign(data.authUrl);
    } catch (err) {
      setError(describeIntegrationError(err, "Failed to start connection."));
      setWorking(null);
    }
  };

  const sync = async () => {
    setWorking("sync");
    setError(null);
    setMessage(null);
    try {
      const result = await authFetch<{ upserted: number; deleted: number }>(
        "/api/integrations/google-calendar/sync",
        { method: "POST" },
      );
      setMessage(`Synced ${result.upserted} event${result.upserted === 1 ? "" : "s"}.`);
      await loadStatus();
    } catch (err) {
      setError(describeIntegrationError(err, "Sync failed."));
    } finally {
      setWorking(null);
    }
  };

  const disconnect = async () => {
    setWorking("disconnect");
    setError(null);
    setMessage(null);
    try {
      await authFetch("/api/integrations/google-calendar/status", {
        method: "DELETE",
      });
      setCalendars([]);
      setMessage("Google Calendar disconnected.");
      await loadStatus();
    } catch (err) {
      setError(describeIntegrationError(err, "Disconnect failed."));
    } finally {
      setWorking(null);
    }
  };

  const toggleCalendar = async (calendarId: string) => {
    const next = new Set(selected);
    if (next.has(calendarId)) next.delete(calendarId);
    else next.add(calendarId);
    const calendarIds = Array.from(next);
    setStatus((current) =>
      current ? { ...current, selectedCalendarIds: calendarIds } : current,
    );
    try {
      await authFetch("/api/integrations/google-calendar/calendars", {
        method: "PATCH",
        body: JSON.stringify({ calendarIds }),
      });
    } catch (err) {
      setError(describeIntegrationError(err, "Failed to save calendars."));
      await loadStatus();
    }
  };

  if (loading) {
    return <p className="text-sm text-neutral-400">Loading Google Calendar...</p>;
  }

  const failed =
    error ??
    (connectResult === "error" && !connected
      ? "Google Calendar didn't connect. Try again."
      : null);
  return (
    <div className="text-sm">
      {connected ? (
        <>
          <p className="break-words text-neutral-100">
            {status?.accountEmail ?? status?.accountName ?? "Connected"}
          </p>
          <p className="text-neutral-400">
            Last sync: {formatSyncTime(status?.lastSyncAt)}. New events come in when you sync.
          </p>
        </>
      ) : (
        <p className="text-neutral-400">
          {setupRequired
            ? "Add the production Firebase Admin secret before connecting."
            : "See its events in your calendar and on Today."}
        </p>
      )}

      {connected && calendars.length > 0 ? (
        <div role="group" aria-label="Calendars to import" className="mt-3">
          <p className="font-medium text-neutral-200">Calendars to import</p>
          <ul className="mt-1 divide-y divide-white/10">
            {calendars.map((calendar) => (
              <li key={calendar.id} className="py-0.5">
                <CheckRow
                  label={calendar.summary}
                  checked={selected.has(calendar.id)}
                  onToggle={() => void toggleCalendar(calendar.id)}
                  detail={calendar.primary ? "Main calendar" : undefined}
                  strikeWhenChecked={false}
                />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {connected && calendars.length === 0 ? (
        <p className="mt-2 text-neutral-400">No calendars loaded yet. Sync to load them.</p>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2">
        {connected ? (
          <>
            <button
              type="button"
              onClick={sync}
              disabled={Boolean(working)}
              className={SUBMIT_BUTTON_CLASS}
            >
              <RefreshCw
                aria-hidden="true"
                className={clsx("h-4 w-4", working === "sync" && "animate-spin")}
              />
              Sync now
            </button>
            <button
              type="button"
              onClick={disconnect}
              disabled={Boolean(working)}
              aria-label="Disconnect Google Calendar"
              className={CARD_BUTTON_CLASS}
            >
              Disconnect
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={connect}
            disabled={setupRequired || Boolean(working)}
            className={SUBMIT_BUTTON_CLASS}
          >
            <ExternalLink aria-hidden="true" className="h-4 w-4" />
            Connect
          </button>
        )}
      </div>

      {message || (connected && connectResult === "connected") ? (
        <p role="status" className="mt-3 text-emerald-300">
          {message ?? "Google Calendar is connected."}
        </p>
      ) : null}
      {setupRequired && status?.setupMessage ? (
        <p className="mt-3 break-words text-amber-200">{status.setupMessage}</p>
      ) : null}
      {status?.lastSyncError ? (
        <p className="mt-3 break-words text-amber-200">{status.lastSyncError}</p>
      ) : null}
      <InlineError>{failed}</InlineError>
    </div>
  );
}

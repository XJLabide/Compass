"use client";

import { useCallback, useState } from "react";
import { serverTimestamp, setDoc } from "firebase/firestore";

import SettingRow, { SETTING_FIELD_CLASS, SettingRows } from "@/components/settings/SettingRow";
import Card, { InlineError } from "@/components/ui/Card";
import Choice from "@/components/ui/Choice";
import { useUserData } from "@/lib/data/UserDataProvider";
import { profilePath } from "@/lib/db/paths";
import { useNotificationPermission } from "@/components/NotificationsManager";

/**
 * Settings panel section for daily reminder notifications. Handles:
 *   - Permission prompt
 *   - Toggle on/off (stored in profile.notificationsEnabled)
 *   - Reminder time picker (stored in profile.reminderTime "HH:MM")
 */
export default function NotificationsSection() {
  const { uid, profile } = useUserData();
  const { permission, request } = useNotificationPermission();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const enabled = profile?.notificationsEnabled === true;
  const reminderTime = profile?.reminderTime ?? "21:00";

  const persist = useCallback(
    async (patch: { notificationsEnabled?: boolean; reminderTime?: string }) => {
      if (!uid) return;
      setSaving(true);
      setError(null);
      try {
        await setDoc(
          profilePath(uid),
          { ...patch, updatedAt: serverTimestamp() },
          { merge: true },
        );
      } catch (err) {
        console.error("Saving the reminder failed", err);
        setError("Couldn't save that. Try again.");
      } finally {
        setSaving(false);
      }
    },
    [uid],
  );

  const setEnabled = async (next: boolean) => {
    if (next === enabled || saving) return;
    setError(null);
    if (next) {
      const perm = await request();
      if (perm !== "granted") {
        if (perm === "unsupported") {
          setError("This browser doesn't support notifications.");
        } else if (perm === "denied") {
          setError(
            "Notifications are blocked in your browser settings. Enable them there first.",
          );
        }
        return;
      }
      await persist({ notificationsEnabled: true });
    } else {
      await persist({ notificationsEnabled: false });
    }
  };

  const handleTimeChange = (next: string) => {
    if (!next || next === reminderTime) return;
    void persist({ reminderTime: next });
  };

  return (
    <Card id="settings-reminder" title="Reminder">
      <SettingRows>
        <SettingRow
          title="Daily reminder"
          detail="Once a day, if you haven't logged anything yet. It only works while Compass is open."
        >
          <Choice selected={enabled} onClick={() => void setEnabled(true)}>
            On
          </Choice>
          <Choice selected={!enabled} onClick={() => void setEnabled(false)}>
            Off
          </Choice>
        </SettingRow>
        {enabled ? (
          <SettingRow title="Reminder time" htmlFor="settings-reminder-time">
            <input
              id="settings-reminder-time"
              type="time"
              value={reminderTime}
              onChange={(e) => handleTimeChange(e.target.value)}
              className={`${SETTING_FIELD_CLASS} cashflow-date-input [color-scheme:dark]`}
            />
          </SettingRow>
        ) : null}
      </SettingRows>
      {permission === "denied" && !error ? (
        <p className="mt-3 text-sm text-amber-200">
          Your browser is blocking notifications. Allow them in its settings first.
        </p>
      ) : null}
      <InlineError>{error}</InlineError>
    </Card>
  );
}

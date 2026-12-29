"use client";

import { useCallback, useState } from "react";
import { serverTimestamp, setDoc } from "firebase/firestore";

import SettingRow, { SETTING_FIELD_CLASS, SettingRows } from "@/components/settings/SettingRow";
import Card, { InlineError } from "@/components/ui/Card";
import { useUserData } from "@/lib/data/UserDataProvider";
import { profilePath } from "@/lib/db/paths";
import {
  DEFAULT_BED_TIME,
  DEFAULT_WAKE_TIME,
} from "@/lib/today/timeOfDay";

/**
 * Settings panel: custom wake + bed times. Decides Today's time of day.
 * Both default to 07:00 / 23:00 when unset.
 */
export default function DayWindowSection() {
  const { uid, profile } = useUserData();
  const [error, setError] = useState<string | null>(null);

  const wake = profile?.wakeTime ?? DEFAULT_WAKE_TIME;
  const bed = profile?.bedTime ?? DEFAULT_BED_TIME;

  const persist = useCallback(
    async (patch: { wakeTime?: string; bedTime?: string }) => {
      if (!uid) return;
      setError(null);
      try {
        await setDoc(
          profilePath(uid),
          { ...patch, updatedAt: serverTimestamp() },
          { merge: true },
        );
      } catch (err) {
        console.error("Saving the day window failed", err);
        setError("Couldn't save that time. Try again.");
      }
    },
    [uid],
  );

  // The fields stay enabled while saving: a time is picked in several steps,
  // and disabling one would close the phone's picker after the first.
  return (
    <Card id="settings-day" title="Your day">
      <SettingRows>
        <SettingRow title="Wake time" detail="Morning starts here" htmlFor="settings-wake-time">
          <input
            id="settings-wake-time"
            type="time"
            value={wake}
            onChange={(e) => {
              const next = e.target.value;
              if (next && next !== wake) void persist({ wakeTime: next });
            }}
            className={`${SETTING_FIELD_CLASS} cashflow-date-input [color-scheme:dark]`}
          />
        </SettingRow>
        <SettingRow
          title="Bed time"
          detail="Evening starts 4 hours before, when Today puts your day review first. It can be earlier than your wake time, for night shifts."
          htmlFor="settings-bed-time"
        >
          <input
            id="settings-bed-time"
            type="time"
            value={bed}
            onChange={(e) => {
              const next = e.target.value;
              if (next && next !== bed) void persist({ bedTime: next });
            }}
            className={`${SETTING_FIELD_CLASS} cashflow-date-input [color-scheme:dark]`}
          />
        </SettingRow>
      </SettingRows>
      <InlineError>{error}</InlineError>
    </Card>
  );
}

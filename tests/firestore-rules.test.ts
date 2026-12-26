/**
 * Jest-style Firestore rules tests retained for a future test-runner setup.
 * The runnable emulator smoke check is `npm run verify:firestore-rules`.
 */
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { readFileSync } from "fs";
import { resolve } from "path";
import {
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
} from "firebase/firestore";

const PROJECT_ID = "demo-compass-rules";
const USER_EMAIL = "user@example.com";

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: readFileSync(resolve(__dirname, "../firestore.rules"), "utf8"),
      host: "127.0.0.1",
      port: 8281,
    },
  });
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
});

function ownedDb(uid: string, email = USER_EMAIL) {
  return env
    .authenticatedContext(uid, { email, email_verified: true })
    .firestore();
}

function unauthDb() {
  return env.unauthenticatedContext().firestore();
}

describe("default-deny", () => {
  test("unauthenticated read on user subtree is denied", async () => {
    const db = unauthDb();
    await assertFails(getDoc(doc(db, "users/alice/profile/profile")));
  });

  test("unauthenticated write on user subtree is denied", async () => {
    const db = unauthDb();
    await assertFails(
      setDoc(doc(db, "users/alice/daily/2026-05-13"), {
        localDate: "2026-05-13",
      }),
    );
  });

  test("unauthenticated read of a random root path is denied", async () => {
    const db = unauthDb();
    await assertFails(getDoc(doc(db, "random/path")));
  });
});

describe("cross-user isolation", () => {
  test("signed-in user cannot read another uid's data", async () => {
    // Seed alice's profile via the privileged context.
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "users/alice/profile/profile"), {
        displayName: "Alice",
        unitSystem: "metric",
        proteinTargetG: 160,
        weeklyGainLb: 0.5,
        timezone: "UTC",
      });
    });

    const bob = ownedDb("bob");
    await assertFails(getDoc(doc(bob, "users/alice/profile/profile")));
  });

  test("signed-in user cannot write to another uid's subtree", async () => {
    const bob = ownedDb("bob");
    await assertFails(
      setDoc(doc(bob, "users/alice/daily/2026-05-13"), {
        localDate: "2026-05-13",
        bodyweightKg: 80,
      }),
    );
  });
});

describe("owner access", () => {
  test("signed-in user can read/write their own subtree", async () => {
    const db = ownedDb("alice");
    await assertSucceeds(
      setDoc(doc(db, "users/alice/daily/2026-05-13"), {
        localDate: "2026-05-13",
        bodyweightKg: 80.5,
      }),
    );
    await assertSucceeds(getDoc(doc(db, "users/alice/daily/2026-05-13")));
  });
});

describe("daily field validators", () => {
  test("sleepHours: 30 is rejected", async () => {
    const db = ownedDb("alice");
    await assertFails(
      setDoc(doc(db, "users/alice/daily/2026-05-13"), {
        localDate: "2026-05-13",
        sleepHours: 30,
      }),
    );
  });

  test("bodyweightKg: -5 is rejected", async () => {
    const db = ownedDb("alice");
    await assertFails(
      setDoc(doc(db, "users/alice/daily/2026-05-13"), {
        localDate: "2026-05-13",
        bodyweightKg: -5,
      }),
    );
  });

  test("mood: 9 is rejected (range 1..5)", async () => {
    const db = ownedDb("alice");
    await assertFails(
      setDoc(doc(db, "users/alice/daily/2026-05-13"), {
        localDate: "2026-05-13",
        mood: 9,
      }),
    );
  });

  test("sleepQuality: 5 is accepted", async () => {
    const db = ownedDb("alice");
    await assertSucceeds(
      setDoc(doc(db, "users/alice/daily/2026-05-13"), {
        localDate: "2026-05-13",
        sleepHours: 7.5,
        sleepQuality: 5,
        proteinG: 180,
        mood: 4,
      }),
    );
  });

  test("up to three priorities and a review time are accepted", async () => {
    const db = ownedDb("alice");
    const priority = (id: string) => ({ id, title: `Priority ${id}` });
    await assertSucceeds(
      setDoc(doc(db, "users/alice/daily/2026-05-13"), {
        localDate: "2026-05-13",
        priorities: [priority("1"), priority("2"), priority("3")],
        reviewedAt: new Date(),
      }),
    );
    await assertFails(
      setDoc(doc(db, "users/alice/daily/2026-05-13"), {
        localDate: "2026-05-13",
        priorities: ["1", "2", "3", "4"].map(priority),
      }),
    );
    await assertFails(
      setDoc(doc(db, "users/alice/daily/2026-05-13"), {
        localDate: "2026-05-13",
        reviewedAt: "2026-05-13",
      }),
    );
  });

  test("missing localDate is rejected", async () => {
    const db = ownedDb("alice");
    await assertFails(
      setDoc(doc(db, "users/alice/daily/2026-05-13"), {
        bodyweightKg: 80,
      }),
    );
  });
});

describe("sessions validator", () => {
  test("valid session with sets array is accepted", async () => {
    const db = ownedDb("alice");
    await assertSucceeds(
      setDoc(doc(db, "users/alice/sessions/abc"), {
        localDate: "2026-05-13",
        name: "Upper A",
        sets: [
          { exerciseId: "bench", weightKg: 80, reps: 5, order: 0 },
        ],
      }),
    );
  });

  test("non-list sets is rejected", async () => {
    const db = ownedDb("alice");
    await assertFails(
      setDoc(doc(db, "users/alice/sessions/abc"), {
        localDate: "2026-05-13",
        name: "Upper A",
        sets: "not-a-list",
      }),
    );
  });

  test("missing name is rejected", async () => {
    const db = ownedDb("alice");
    await assertFails(
      setDoc(doc(db, "users/alice/sessions/abc"), {
        localDate: "2026-05-13",
        sets: [],
      }),
    );
  });
});

describe("profile validator", () => {
  test("invalid unitSystem is rejected", async () => {
    const db = ownedDb("alice");
    await assertFails(
      setDoc(doc(db, "users/alice/profile/profile"), {
        displayName: "Alice",
        unitSystem: "furlongs",
        proteinTargetG: 160,
        weeklyGainLb: 0.5,
        timezone: "UTC",
      }),
    );
  });

  test("negative proteinTargetG is rejected", async () => {
    const db = ownedDb("alice");
    await assertFails(
      setDoc(doc(db, "users/alice/profile/profile"), {
        displayName: "Alice",
        unitSystem: "metric",
        proteinTargetG: -10,
        weeklyGainLb: 0.5,
        timezone: "UTC",
      }),
    );
  });

  test("well-formed profile is accepted", async () => {
    const db = ownedDb("alice");
    await assertSucceeds(
      setDoc(doc(db, "users/alice/profile/profile"), {
        displayName: "Alice",
        unitSystem: "metric",
        proteinTargetG: 160,
        weeklyGainLb: 0.5,
        timezone: "America/New_York",
      }),
    );
  });
});

describe("prs validator", () => {
  test("negative weightKg is rejected", async () => {
    const db = ownedDb("alice");
    await assertFails(
      setDoc(doc(db, "users/alice/prs/pr1"), {
        exerciseId: "bench",
        exerciseName: "Bench Press",
        weightKg: -1,
        reps: 5,
        e1RMKg: 90,
        sessionId: "sess1",
        localDate: "2026-05-13",
      }),
    );
  });

  test("valid PR is accepted", async () => {
    const db = ownedDb("alice");
    await assertSucceeds(
      setDoc(doc(db, "users/alice/prs/pr1"), {
        exerciseId: "bench",
        exerciseName: "Bench Press",
        weightKg: 100,
        reps: 5,
        e1RMKg: 115,
        sessionId: "sess1",
        localDate: "2026-05-13",
      }),
    );
  });
});

describe("google calendar integration rules", () => {
  test("owner can read integration status but cannot write it directly", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(
        doc(ctx.firestore(), "users/alice/integrations/google_calendar"),
        {
          provider: "google_calendar",
          status: "connected",
          selectedCalendarIds: ["primary"],
          syncWindowPastDays: 30,
          syncWindowFutureDays: 90,
        },
      );
    });

    const db = ownedDb("alice");
    await assertSucceeds(
      getDoc(doc(db, "users/alice/integrations/google_calendar")),
    );
    await assertFails(
      setDoc(doc(db, "users/alice/integrations/google_calendar"), {
        provider: "google_calendar",
        status: "connected",
        selectedCalendarIds: ["primary"],
        syncWindowPastDays: 30,
        syncWindowFutureDays: 90,
      }),
    );
  });

  test("clients cannot read or write integration secrets", async () => {
    const db = ownedDb("alice");
    await assertFails(getDoc(doc(db, "integrationSecrets/alice_google_calendar")));
    await assertFails(
      setDoc(doc(db, "integrationSecrets/alice_google_calendar"), {
        refreshToken: "secret",
      }),
    );
  });

  test("external google calendar metadata is accepted on calendar items", async () => {
    const db = ownedDb("alice");
    await assertSucceeds(
      setDoc(doc(db, "users/alice/calendarItems/gcal_abc"), {
        type: "event",
        title: "Google event",
        active: true,
        recurrence: "none",
        date: "2026-05-13",
        startTime: "09:00",
        endTime: "10:00",
        externalSource: "google_calendar",
        externalCalendarId: "primary",
        externalEventId: "evt",
        externalInstanceId: "evt_20260513",
        externalUrl: "https://calendar.google.com/calendar/event?eid=abc",
        externalUpdatedAt: "2026-05-12T12:00:00.000Z",
        externalSyncedAt: serverTimestamp(),
      }),
    );
  });
});

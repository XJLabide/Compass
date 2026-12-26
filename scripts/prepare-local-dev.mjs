import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { initializeApp, deleteApp } from "firebase/app";
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  signInWithEmailAndPassword,
} from "firebase/auth";
import {
  connectFirestoreEmulator,
  doc,
  getDoc,
  getFirestore,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";

const projectId = "demo-compass-local";
const email = "local-dev@compass.test";
const password = "local-dev-password";
const databaseId = "p-tracker";

/**
 * An emulator left running from an earlier session keeps the rules it started
 * with, so load the checked-in rules on every start. Local data is kept.
 */
async function loadFirestoreRules() {
  const content = await readFile(new URL("../firestore.rules", import.meta.url), "utf8");
  // The named database has its own rules, separate from the project default.
  const response = await fetch(
    `http://127.0.0.1:8281/emulator/v1/projects/${projectId}/databases/${databaseId}:securityRules`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rules: { files: [{ name: "firestore.rules", content }] } }),
      signal: AbortSignal.timeout(15_000),
    },
  );
  if (!response.ok) {
    throw new Error(
      `Could not load firestore.rules into the local emulator (${response.status}): ${await response.text()}`,
    );
  }
  process.stdout.write("Loaded firestore.rules into the local emulator.\n");
}

await loadFirestoreRules();

const app = initializeApp(
  {
    apiKey: "demo-api-key",
    authDomain: "localhost",
    projectId,
    storageBucket: `${projectId}.appspot.com`,
    messagingSenderId: "000000000000",
    appId: "1:000000000000:web:local-dev-seed",
  },
  `local-dev-seed-${randomUUID()}`,
);

try {
  const auth = getAuth(app);
  connectAuthEmulator(auth, "http://127.0.0.1:9299", {
    disableWarnings: true,
  });

  let user;
  try {
    ({ user } = await signInWithEmailAndPassword(auth, email, password));
  } catch (error) {
    if (error?.code !== "auth/user-not-found") throw error;
    ({ user } = await createUserWithEmailAndPassword(auth, email, password));
  }

  const db = getFirestore(app, databaseId);
  connectFirestoreEmulator(db, "127.0.0.1", 8281);
  const profileRef = doc(db, "users", user.uid, "profile", "profile");
  const profile = await getDoc(profileRef);
  if (!profile.exists()) {
    await setDoc(profileRef, {
      displayName: "Local Developer",
      unitSystem: "metric",
      proteinTargetG: 0,
      weeklyGainLb: 0,
      currency: "PHP",
      timezone: "Asia/Manila",
      routineTimeBlocks: [],
      onboarded: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  process.stdout.write(`Local emulator account ready: ${email}\n`);
} finally {
  await deleteApp(app);
}

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { FieldValue, Timestamp } from "firebase-admin/firestore";

import { getAdminDb } from "@/lib/server/firebaseAdmin";

const CREDENTIAL_COLLECTION = "fitnessWebhookCredentials";
const TOKEN_PREFIX = "cmpfit1";
const TOKEN_ID_BYTES = 12;
const TOKEN_SECRET_BYTES = 32;

function integrationRef(uid: string) {
  return getAdminDb()
    .collection("users")
    .doc(uid)
    .collection("fitnessIntegrations")
    .doc("conduit");
}

function credentialRef(credentialId: string) {
  return getAdminDb().collection(CREDENTIAL_COLLECTION).doc(credentialId);
}

function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export async function issueConduitCredential(uid: string) {
  const credentialId = randomBytes(TOKEN_ID_BYTES).toString("hex");
  const secret = randomBytes(TOKEN_SECRET_BYTES).toString("base64url");
  const token = `${TOKEN_PREFIX}.${credentialId}.${secret}`;
  const secretRef = credentialRef(credentialId);
  const stateRef = integrationRef(uid);
  const db = getAdminDb();

  await db.runTransaction(async (transaction) => {
    const stateSnapshot = await transaction.get(stateRef);
    const oldCredentialId = stateSnapshot.data()?.credentialId as string | undefined;
    const oldCredentialRef = oldCredentialId ? credentialRef(oldCredentialId) : null;
    const oldCredentialSnapshot = oldCredentialRef
      ? await transaction.get(oldCredentialRef)
      : null;

    if (oldCredentialRef && oldCredentialSnapshot?.exists) {
      transaction.update(oldCredentialRef, {
        revokedAt: FieldValue.serverTimestamp(),
        revokeReason: "rotated",
      });
    }

    transaction.create(secretRef, {
      uid,
      tokenHash: sha256(token),
      createdAt: FieldValue.serverTimestamp(),
    });
    transaction.set(
      stateRef,
      {
        provider: "conduit_health_sync",
        status: "connected",
        credentialId,
        credentialCreatedAt: Timestamp.now(),
        connectedAt: Timestamp.now(),
        updatedAt: FieldValue.serverTimestamp(),
        lastSyncError: FieldValue.delete(),
      },
      { merge: true },
    );
  });

  return { token, credentialCreatedAt: new Date().toISOString() };
}

export async function revokeConduitCredential(uid: string) {
  const stateRef = integrationRef(uid);
  const db = getAdminDb();
  await db.runTransaction(async (transaction) => {
    const stateSnapshot = await transaction.get(stateRef);
    const credentialId = stateSnapshot.data()?.credentialId as string | undefined;
    const secretRef = credentialId ? credentialRef(credentialId) : null;
    const secretSnapshot = secretRef ? await transaction.get(secretRef) : null;

    if (secretRef && secretSnapshot?.exists) {
      transaction.update(secretRef, {
        revokedAt: FieldValue.serverTimestamp(),
        revokeReason: "revoked_by_owner",
      });
    }
    transaction.set(
      stateRef,
      {
        provider: "conduit_health_sync",
        status: "disconnected",
        credentialId: FieldValue.delete(),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
  });
}

export async function getConduitCredentialStatus(uid: string) {
  const snapshot = await integrationRef(uid).get();
  const data = snapshot.data() ?? {};
  return {
    status: data.status === "connected" ? "connected" : "disconnected",
    hasToken: typeof data.credentialId === "string",
    credentialCreatedAt: toIso(data.credentialCreatedAt),
    connectedAt: toIso(data.connectedAt),
    lastTestConnectionAt: toIso(data.lastTestConnectionAt),
    lastReceivedAt: toIso(data.lastReceivedAt),
    lastImportedAt: toIso(data.lastImportedAt),
    lastSyncError: typeof data.lastSyncError === "string" ? data.lastSyncError : null,
    lastAcceptedCount: typeof data.lastAcceptedCount === "number" ? data.lastAcceptedCount : 0,
    lastDedupedCount: typeof data.lastDedupedCount === "number" ? data.lastDedupedCount : 0,
    lastDeletedCount: typeof data.lastDeletedCount === "number" ? data.lastDeletedCount : 0,
    lastSkippedWorkoutSources: Array.isArray(data.lastSkippedWorkoutSources)
      ? data.lastSkippedWorkoutSources.flatMap((source: unknown) => {
        if (!source || typeof source !== "object") return [];
        const item = source as Record<string, unknown>;
        return [{
          name: typeof item.name === "string" ? item.name.slice(0, 160) : "",
          bundleId: typeof item.bundleId === "string" ? item.bundleId.slice(0, 256) : "",
          productType: typeof item.productType === "string" ? item.productType.slice(0, 160) : "",
        }];
      }).slice(0, 5)
      : [],
  };
}

export async function recordConduitSyncError(uid: string, message: string) {
  await integrationRef(uid).set({
    provider: "conduit_health_sync",
    status: "connected",
    lastSyncError: message.slice(0, 300),
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
}

function toIso(value: unknown): string | null {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (value instanceof Date) return value.toISOString();
  return null;
}

export async function authenticateConduitRequest(authorization: string | null) {
  const match = authorization?.match(
    /^Bearer\s+(cmpfit1\.([a-f0-9]{24})\.([A-Za-z0-9_-]{43}))$/i,
  );
  if (!match) return null;

  const [, token, credentialId] = match;
  const snapshot = await credentialRef(credentialId).get();
  const data = snapshot.data();
  if (!snapshot.exists || !data || data.revokedAt || typeof data.uid !== "string" || typeof data.tokenHash !== "string") {
    return null;
  }

  const expected = Buffer.from(data.tokenHash, "hex");
  const received = Buffer.from(sha256(token), "hex");
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null;
  return { uid: data.uid as string };
}

export const CONDUIT_TOKEN_PREFIX = TOKEN_PREFIX;

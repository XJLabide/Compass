import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";

import { getAdminDb, isFirebaseAdminConfigError, requireUid } from "@/lib/server/firebaseAdmin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  try {
    const uid = await requireUid(request);
    const body = await request.json().catch(() => null) as { workoutUUID?: unknown; sessionId?: unknown } | null;
    if (!body || typeof body.workoutUUID !== "string" || !UUID_RE.test(body.workoutUUID)) {
      return NextResponse.json({ error: "A valid Health workout ID is required." }, { status: 400 });
    }
    if (body.sessionId !== null && typeof body.sessionId !== "string") {
      return NextResponse.json({ error: "A Compass session ID or null is required." }, { status: 400 });
    }
    const uuid = body.workoutUUID.toLowerCase();
    const db = getAdminDb();
    const healthRef = db.collection("users").doc(uid).collection("sessions").doc("health-" + uuid);
    const compassRef = typeof body.sessionId === "string"
      ? db.collection("users").doc(uid).collection("sessions").doc(body.sessionId)
      : null;

    await db.runTransaction(async (transaction) => {
      const healthSnapshot = await transaction.get(healthRef);
      const health = healthSnapshot.data();
      if (!healthSnapshot.exists || health?.source !== "apple_health" || health.healthKitStatus === "deleted") {
        throw new Response("Imported workout not found.", { status: 404 });
      }
      const previousLinkedId = typeof health.linkedSessionId === "string" ? health.linkedSessionId : null;
      const previousManualRef = previousLinkedId
        ? db.collection("users").doc(uid).collection("sessions").doc(previousLinkedId)
        : null;
      const manualSnapshot = compassRef ? await transaction.get(compassRef) : null;
      const previousManualSnapshot = previousManualRef && previousLinkedId !== body.sessionId
        ? await transaction.get(previousManualRef)
        : null;

      if (compassRef && manualSnapshot) {
        const manual = manualSnapshot.data();
        if (!manualSnapshot.exists || !manual || manual.source === "apple_health" || manual.status === "discarded") {
          throw new Response("That Compass session cannot be linked.", { status: 409 });
        }
        if (manual.linkedHealthKitWorkoutUUID && manual.linkedHealthKitWorkoutUUID !== uuid) {
          throw new Response("That Compass session is already linked to another Watch workout.", { status: 409 });
        }
        const importedType = health.activityType ?? "weight_lifting";
        const manualType = manual.activityType ?? "weight_lifting";
        if (manualType !== importedType) {
          throw new Response("The Compass and Watch activity types do not match.", { status: 409 });
        }
        transaction.update(healthRef, {
          linkedSessionId: body.sessionId,
          healthKitLinkStatus: "linked",
          healthKitLinkCandidates: FieldValue.delete(),
          updatedAt: FieldValue.serverTimestamp(),
        });
        transaction.update(compassRef, {
          linkedHealthKitWorkoutUUID: uuid,
          updatedAt: FieldValue.serverTimestamp(),
        });
      } else {
        transaction.update(healthRef, {
          linkedSessionId: FieldValue.delete(),
          healthKitLinkStatus: "separate",
          healthKitLinkCandidates: FieldValue.delete(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      if (previousManualRef && previousLinkedId !== body.sessionId && previousManualSnapshot?.exists
        && previousManualSnapshot.data()?.linkedHealthKitWorkoutUUID === uuid) {
        transaction.update(previousManualRef, {
          linkedHealthKitWorkoutUUID: FieldValue.delete(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
    });

    return NextResponse.json({ linked: typeof body.sessionId === "string" }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Response) return error;
    if (isFirebaseAdminConfigError(error)) return NextResponse.json({ error: error.message }, { status: 503 });
    return NextResponse.json({ error: "Could not update the workout link." }, { status: 500 });
  }
}

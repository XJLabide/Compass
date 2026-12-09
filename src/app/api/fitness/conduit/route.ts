import { NextResponse } from "next/server";

import { authenticateConduitRequest, recordConduitSyncError } from "@/lib/server/conduitHealth";
import { ConduitPayloadError, ConduitSourceVerificationError, ingestConduitEnvelope, parseConduitEnvelope } from "@/lib/server/conduitIngestion";
import { isFirebaseAdminConfigError } from "@/lib/server/firebaseAdmin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;

// Vercel's standard request-body limit is 4.5 MB. Fitness routes are not
// imported, so normal workout + heart-rate batches stay comfortably below it.
const MAX_BODY_BYTES = 4 * 1024 * 1024;

async function readJsonWithinLimit(request: Request): Promise<unknown> {
  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (declaredLength > MAX_BODY_BYTES) throw new RangeError("Payload is too large.");
  if (!request.body) throw new SyntaxError("A JSON request body is required.");

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new RangeError("Payload is too large.");
    }
    chunks.push(value);
  }

  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder().decode(body)) as unknown;
}

export async function POST(request: Request) {
  let owner: { uid: string } | null;
  try {
    owner = await authenticateConduitRequest(request.headers.get("authorization"));
  } catch (error) {
    if (isFirebaseAdminConfigError(error)) {
      return NextResponse.json({ error: "Webhook storage is not configured." }, { status: 503 });
    }
    return NextResponse.json({ error: "Webhook authentication is unavailable." }, { status: 503 });
  }
  if (!owner) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });

  if (!(request.headers.get("content-type") ?? "").toLowerCase().includes("application/json")) {
    return NextResponse.json({ error: "Expected application/json." }, { status: 415 });
  }

  let rawPayload: unknown;
  try {
    rawPayload = await readJsonWithinLimit(request);
  } catch (error) {
    if (error instanceof RangeError) {
      return NextResponse.json({ error: "Payload is too large. Disable workout routes in Conduit and retry." }, { status: 413 });
    }
    return NextResponse.json({ error: "Malformed JSON." }, { status: 400 });
  }

  try {
    const envelope = parseConduitEnvelope(rawPayload);
    const result = await ingestConduitEnvelope(owner.uid, envelope);
    return NextResponse.json({
      accepted: result.accepted,
      deduped: result.deduped,
      deleted: result.deleted,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof ConduitPayloadError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (error instanceof ConduitSourceVerificationError) {
      await recordConduitSyncError(owner.uid, "A workout arrived without Apple Watch source metadata. It was not imported; Conduit will retry.").catch(() => undefined);
      return NextResponse.json({ error: "Workout source metadata is incomplete. Delivery will retry." }, { status: 503 });
    }
    if (isFirebaseAdminConfigError(error)) {
      return NextResponse.json({ error: "Webhook storage is not configured." }, { status: 503 });
    }
    // Conduit retries 5xx responses with exponential backoff. Do not log the
    // request body: it contains private HealthKit data.
    return NextResponse.json({ error: "Delivery could not be stored; Conduit can retry it." }, { status: 503 });
  }
}

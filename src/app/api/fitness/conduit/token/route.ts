import { NextResponse } from "next/server";

import {
  FirebaseAdminConfigError,
  isFirebaseAdminConfigError,
  requireUid,
} from "@/lib/server/firebaseAdmin";
import {
  getConduitCredentialStatus,
  issueConduitCredential,
  revokeConduitCredential,
} from "@/lib/server/conduitHealth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function handleError(error: unknown) {
  if (error instanceof Response) return error;
  if (isFirebaseAdminConfigError(error)) {
    return NextResponse.json({ error: error.message }, { status: 503 });
  }
  return NextResponse.json({ error: "Could not update the Conduit connection." }, { status: 500 });
}

export async function GET(request: Request) {
  try {
    const uid = await requireUid(request);
    const status = await getConduitCredentialStatus(uid);
    return NextResponse.json({ status }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: Request) {
  try {
    const uid = await requireUid(request);
    const result = await issueConduitCredential(uid);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const uid = await requireUid(request);
    await revokeConduitCredential(uid);
    return NextResponse.json({ revoked: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleError(error);
  }
}

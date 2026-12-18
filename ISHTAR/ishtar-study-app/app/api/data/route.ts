import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { EMPTY_CLOUD_STUDY_DATA, isCloudStudyData, isWritableCloudStudyData } from "@/lib/study-data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const MAX_DOCUMENT_BYTES = 1_000_000;

class PayloadTooLargeError extends Error {}

async function readJsonBody(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) return null;

  const chunks: Uint8Array[] = [];
  let byteLength = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      byteLength += value.byteLength;
      if (byteLength > MAX_DOCUMENT_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new PayloadTooLargeError();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

async function getUserId() {
  const session = await auth.api.getSession({ headers: await headers() });
  return session?.user.id ?? null;
}

export async function GET() {
  try {
    const userId = await getUserId();
    if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const result = await db.query<{ data: unknown; revision: string; schema_version: number }>(
      "SELECT data, revision, schema_version FROM public.user_app_data WHERE user_id = $1",
      [userId],
    );
    if (result.rowCount === 0) {
      return NextResponse.json({ data: EMPTY_CLOUD_STUDY_DATA, revision: 0 });
    }
    const row = result.rows[0];
    const revision = Number(row.revision);
    if (row.schema_version !== 1 || !isCloudStudyData(row.data) || !Number.isSafeInteger(revision) || revision < 1) {
      console.error("Study data validation failed", "stored document rejected");
      return NextResponse.json({ error: "Saved study data could not be validated. It was left unchanged." }, { status: 500 });
    }
    return NextResponse.json({ data: row.data, revision });
  } catch (error) {
    console.error("Study data read failed", error instanceof Error ? error.name : "unknown error");
    return NextResponse.json({ error: "Unable to load study data." }, { status: 503 });
  }
}

export async function PUT(request: Request) {
  try {
    const userId = await getUserId();
    if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const contentLengthHeader = request.headers.get("content-length");
    const contentLength = contentLengthHeader === null ? 0 : Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > MAX_DOCUMENT_BYTES) {
      return NextResponse.json({ error: "Study data is too large." }, { status: 413 });
    }
    let parsedBody: unknown;
    try {
      parsedBody = await readJsonBody(request);
    } catch (error) {
      if (error instanceof PayloadTooLargeError) {
        return NextResponse.json({ error: "Study data is too large." }, { status: 413 });
      }
      return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
    }
    const body = parsedBody as { data?: unknown; expectedRevision?: unknown } | null;
    if (!body || !isWritableCloudStudyData(body.data) ||
      !Number.isSafeInteger(body.expectedRevision) || Number(body.expectedRevision) < 0) {
      return NextResponse.json({ error: "Invalid study data or revision." }, { status: 400 });
    }
    const serialized = JSON.stringify(body.data);
    if (Buffer.byteLength(serialized, "utf8") > MAX_DOCUMENT_BYTES) {
      return NextResponse.json({ error: "Study data is too large." }, { status: 413 });
    }

    const result = await db.query<{ revision: string }>(
      `INSERT INTO public.user_app_data (user_id, schema_version, data, revision, updated_at)
       SELECT $1, 1, $2::jsonb, 1, now() WHERE $3 = 0
       ON CONFLICT (user_id) DO UPDATE
       SET data = EXCLUDED.data, schema_version = 1,
           revision = CASE WHEN public.user_app_data.revision = $3
             THEN public.user_app_data.revision + 1 ELSE public.user_app_data.revision END,
           updated_at = CASE WHEN public.user_app_data.revision = $3
             THEN now() ELSE public.user_app_data.updated_at END
       WHERE public.user_app_data.revision = $3
          OR public.user_app_data.data = $2::jsonb
       RETURNING revision`,
      [userId, serialized, Number(body.expectedRevision)],
    );
    if (result.rowCount === 0) {
      return NextResponse.json({ error: "Study data changed on another device. Reload before saving." }, { status: 409 });
    }
    return NextResponse.json({ revision: Number(result.rows[0].revision) });
  } catch (error) {
    console.error("Study data write failed", error instanceof Error ? error.name : "unknown error");
    return NextResponse.json({ error: "Unable to save study data." }, { status: 503 });
  }
}

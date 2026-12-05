import { readFile } from "node:fs/promises";
import path from "node:path";

import { NextRequest, NextResponse } from "next/server";

import { getRequestSession } from "@/lib/auth/request-session";
import { parseIdToBigInt } from "@/lib/student-profiles";
import { readPendingProofPath } from "@/lib/teacher-verification";

export const runtime = "nodejs";

function contentType(fileName: string) {
  const extension = path.extname(fileName).toLowerCase();

  if (extension === ".pdf") {
    return "application/pdf";
  }

  if (extension === ".png") {
    return "image/png";
  }

  if (extension === ".jpg" || extension === ".jpeg") {
    return "image/jpeg";
  }

  if (extension === ".webp") {
    return "image/webp";
  }

  if (extension === ".gif") {
    return "image/gif";
  }

  return "application/octet-stream";
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ userId: string }> },
) {
  const session = await getRequestSession(request);

  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  if (session.role !== "admin") {
    return NextResponse.json({ error: "Accès réservé aux administrateurs." }, { status: 403 });
  }

  const { userId: rawUserId } = await context.params;
  const userId = parseIdToBigInt(rawUserId);

  if (!userId) {
    return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });
  }

  const proof = await readPendingProofPath(userId);

  if ("error" in proof) {
    return NextResponse.json({ error: proof.error }, { status: proof.status });
  }

  const bytes = await readFile(proof.path);

  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": contentType(proof.fileName),
      "Content-Disposition": `inline; filename="${proof.fileName.replace(/"/g, "")}"`,
    },
  });
}

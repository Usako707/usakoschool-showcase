import { readFile } from "node:fs/promises";
import path from "node:path";

import { NextRequest, NextResponse } from "next/server";

import { getRequestSession } from "@/lib/auth/request-session";
import { prisma } from "@/lib/db";
import {
  extractManagedResourceFilename,
  inferManagedResourceFileType,
  resolveManagedResourcePath,
} from "@/lib/resource-file-storage";
import { parseIdToBigInt } from "@/lib/student-profiles";
import { canDownloadForumAttachment } from "@/lib/forum";

export const runtime = "nodejs";

function normalizeFilenameBase(input: string) {
  const normalized = input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "");

  return normalized || "ressource";
}

function buildContentDisposition(filename: string) {
  const safeFilename = normalizeFilenameBase(filename);
  const encodedFilename = encodeURIComponent(filename);
  return `attachment; filename="${safeFilename}"; filename*=UTF-8''${encodedFilename}`;
}

function getContentType(fileType: "pdf" | "image", filename: string) {
  if (fileType === "pdf") {
    return "application/pdf";
  }

  const extension = path.extname(filename).toLowerCase();

  if (extension === ".jpg" || extension === ".jpeg") {
    return "image/jpeg";
  }

  if (extension === ".webp") {
    return "image/webp";
  }

  if (extension === ".gif") {
    return "image/gif";
  }

  return "image/png";
}

function resolveTopicSlug(raw: string) {
  return raw.trim().toLowerCase();
}

function resolveAttachmentFilename(
  attachmentFileName: string | null,
  fallbackManagedName: string,
): string {
  const sourceName = (attachmentFileName || "").trim();
  const fallbackExt = path.extname(fallbackManagedName);

  if (!sourceName) {
    return fallbackManagedName;
  }

  if (path.extname(sourceName)) {
    return sourceName;
  }

  return `${sourceName}${fallbackExt}`;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  const session = await getRequestSession(request);
  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  if (!canDownloadForumAttachment(session.role)) {
    return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
  }

  const userId = parseIdToBigInt(session.sub);
  if (!userId) {
    return NextResponse.json({ error: "Session invalide." }, { status: 401 });
  }

  const { slug } = await context.params;
  const normalizedSlug = resolveTopicSlug(slug);
  if (!normalizedSlug) {
    return NextResponse.json({ error: "Sujet invalide." }, { status: 400 });
  }

  const topic = await prisma.forumTopic.findUnique({
    where: { slug: normalizedSlug },
    select: {
      id: true,
      attachmentUrl: true,
      attachmentFileName: true,
      attachmentFileType: true,
    },
  });

  if (!topic || !topic.attachmentUrl) {
    return NextResponse.json({ error: "Aucun fichier joint pour ce sujet." }, { status: 404 });
  }

  const localPath = resolveManagedResourcePath(topic.attachmentUrl);
  const managedName = extractManagedResourceFilename(topic.attachmentUrl);
  const inferredType = inferManagedResourceFileType(topic.attachmentUrl);

  if (!localPath || !managedName || !inferredType) {
    return NextResponse.json(
      { error: "Le fichier joint n'est pas géré par le stockage sécurisé." },
      { status: 400 },
    );
  }

  if (inferredType === "zip") {
    return NextResponse.json(
      { error: "Les fichiers ZIP sont bloqués pour des raisons de sécurité." },
      { status: 400 },
    );
  }

  let localFile: Buffer;
  try {
    localFile = await readFile(localPath);
  } catch {
    return NextResponse.json(
      { error: "Impossible de lire le fichier joint." },
      { status: 500 },
    );
  }

  const filename = resolveAttachmentFilename(topic.attachmentFileName, managedName);
  const headers = {
    "Content-Type": getContentType(inferredType, filename),
    "Content-Disposition": buildContentDisposition(filename),
    "Cache-Control": "no-store, max-age=0",
    Pragma: "no-cache",
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "same-origin",
    "X-Download-Options": "noopen",
  };

  return new NextResponse(new Uint8Array(localFile), {
    status: 200,
    headers,
  });
}

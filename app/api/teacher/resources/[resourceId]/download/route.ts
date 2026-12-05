import { readFile } from "node:fs/promises";
import path from "node:path";

import { NextRequest, NextResponse } from "next/server";

import { getRequestSession } from "@/lib/auth/request-session";
import { prisma } from "@/lib/db";
import {
  extractManagedResourceFilename,
  resolveManagedResourcePath,
} from "@/lib/resource-file-storage";
import { parseIdToBigInt } from "@/lib/student-profiles";
import { canAccessTeacherArea } from "@/lib/teacher-access";
import { resourceVisibleToUser } from "@/lib/teacher-sharing";

export const runtime = "nodejs";

type AccessibleResource = {
  id: bigint;
  title: string;
  fileUrl: string;
  fileType: "pdf" | "zip" | "image";
  level: "Maternelle" | "CP" | "CE1" | "CE2" | "Mixte";
  subject: "Addition" | "Soustraction" | "Multiplication" | "Couleurs" | "Mixte";
  theme: "Fantasy" | "General";
};

function normalizeFilenameBase(input: string) {
  const normalized = input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "");

  return normalized || "ressource";
}

function getFallbackExtension(fileType: AccessibleResource["fileType"]) {
  if (fileType === "pdf") {
    return ".pdf";
  }

  if (fileType === "zip") {
    return ".zip";
  }

  return ".png";
}

function resolveDownloadFilename(resource: AccessibleResource) {
  const fallbackExt = getFallbackExtension(resource.fileType);

  const managedFileName = extractManagedResourceFilename(resource.fileUrl);
  if (managedFileName) {
    return managedFileName;
  }

  return `${normalizeFilenameBase(resource.title)}${fallbackExt}`;
}

function buildContentDisposition(filename: string) {
  const safeFilename = normalizeFilenameBase(filename);
  const encodedFilename = encodeURIComponent(filename);
  return `attachment; filename="${safeFilename}"; filename*=UTF-8''${encodedFilename}`;
}

function getDefaultContentType(fileType: AccessibleResource["fileType"], filename: string) {
  if (fileType === "pdf") {
    return "application/pdf";
  }

  if (fileType === "zip") {
    return "application/zip";
  }

  const extension = path.extname(filename).toLowerCase();

  if (extension === ".jpg" || extension === ".jpeg") {
    return "image/jpeg";
  }

  if (extension === ".webp") {
    return "image/webp";
  }

  if (extension === ".svg") {
    return "image/svg+xml";
  }

  if (extension === ".gif") {
    return "image/gif";
  }

  return "image/png";
}

async function loadAuthenticatedContext(
  request: NextRequest,
  context: { params: Promise<{ resourceId: string }> },
) {
  const session = await getRequestSession(request);

  if (!session) {
    return { error: NextResponse.json({ error: "Non authentifié." }, { status: 401 }) };
  }

  if (!canAccessTeacherArea(session.role)) {
    return {
      error: NextResponse.json({ error: "Accès réservé aux comptes enseignant." }, { status: 403 }),
    };
  }

  const userId = parseIdToBigInt(session.sub);

  if (!userId) {
    return { error: NextResponse.json({ error: "Session invalide." }, { status: 401 }) };
  }

  const { resourceId: rawResourceId } = await context.params;
  const resourceId = parseIdToBigInt(rawResourceId);

  if (!resourceId) {
    return { error: NextResponse.json({ error: "Identifiant ressource invalide." }, { status: 400 }) };
  }

  const resource = await prisma.resource.findFirst({
    where: {
      id: resourceId,
      AND: [resourceVisibleToUser(userId)],
    },
    select: {
      id: true,
      title: true,
      fileUrl: true,
      fileType: true,
      level: true,
      subject: true,
      theme: true,
    },
  });

  if (!resource) {
    return { error: NextResponse.json({ error: "Ressource introuvable." }, { status: 404 }) };
  }

  return { userId, resource };
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ resourceId: string }> },
) {
  const authContext = await loadAuthenticatedContext(request, context);

  if ("error" in authContext) {
    return authContext.error;
  }

  const { userId, resource } = authContext;

  const createdDownload = await prisma.resourceDownload.create({
    data: {
      resourceId: resource.id,
      userId,
    },
    select: {
      id: true,
      downloadedAt: true,
    },
  });

  return NextResponse.json(
    {
      downloadId: createdDownload.id.toString(),
      downloadedAt: createdDownload.downloadedAt,
      resource: {
        id: resource.id.toString(),
        title: resource.title,
        fileUrl: resource.fileUrl,
        fileType: resource.fileType,
        level: resource.level,
        subject: resource.subject,
        theme: resource.theme,
      },
    },
    { status: 201 },
  );
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ resourceId: string }> },
) {
  const authContext = await loadAuthenticatedContext(request, context);

  if ("error" in authContext) {
    return authContext.error;
  }

  const { resource } = authContext;
  const filename = resolveDownloadFilename(resource);
  const contentType = getDefaultContentType(resource.fileType, filename);
  const headers = {
    "Content-Type": contentType,
    "Content-Disposition": buildContentDisposition(filename),
    "Cache-Control": "no-store, max-age=0",
    Pragma: "no-cache",
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "same-origin",
  };

  const localPath = resolveManagedResourcePath(resource.fileUrl);

  if (localPath) {
    try {
      const localFile = await readFile(localPath);
      return new NextResponse(localFile, {
        status: 200,
        headers,
      });
    } catch {
      return NextResponse.json(
        { error: "Impossible de lire le fichier local demandé." },
        { status: 500 },
      );
    }
  }

  return NextResponse.json(
    { error: "Le fichier n'est pas géré par le stockage sécurisé." },
    { status: 400 },
  );
}

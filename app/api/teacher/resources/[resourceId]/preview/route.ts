import { readFile } from "node:fs/promises";
import path from "node:path";

import { NextRequest, NextResponse } from "next/server";

import { getRequestSession } from "@/lib/auth/request-session";
import { prisma } from "@/lib/db";
import { resolveManagedResourcePath } from "@/lib/resource-file-storage";
import { parseIdToBigInt } from "@/lib/student-profiles";
import { canAccessTeacherArea } from "@/lib/teacher-access";
import { resourceVisibleToUser } from "@/lib/teacher-sharing";

export const runtime = "nodejs";

// Sert le fichier d'une ressource EN APERCU (Content-Disposition: inline),
// sans enregistrer de telechargement. Memes regles d'acces que le download :
// compte maitresse/admin + ressource visible (tout le monde, proprietaire, ou partage).

function getPreviewContentType(fileType: "pdf" | "zip" | "image", fileUrl: string) {
  if (fileType === "pdf") {
    return "application/pdf";
  }

  const extension = path.extname(fileUrl).toLowerCase();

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

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ resourceId: string }> },
) {
  const session = await getRequestSession(request);

  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  if (!canAccessTeacherArea(session.role)) {
    return NextResponse.json({ error: "Accès réservé aux comptes enseignant." }, { status: 403 });
  }

  const userId = parseIdToBigInt(session.sub);

  if (!userId) {
    return NextResponse.json({ error: "Session invalide." }, { status: 401 });
  }

  const { resourceId: rawResourceId } = await context.params;
  const resourceId = parseIdToBigInt(rawResourceId);

  if (!resourceId) {
    return NextResponse.json({ error: "Identifiant ressource invalide." }, { status: 400 });
  }

  const resource = await prisma.resource.findFirst({
    where: {
      id: resourceId,
      AND: [resourceVisibleToUser(userId)],
    },
    select: {
      id: true,
      fileUrl: true,
      fileType: true,
    },
  });

  if (!resource) {
    return NextResponse.json({ error: "Ressource introuvable." }, { status: 404 });
  }

  if (resource.fileType === "zip") {
    return NextResponse.json(
      { error: "Pas d'aperçu disponible pour les archives." },
      { status: 400 },
    );
  }

  const localPath = resolveManagedResourcePath(resource.fileUrl);

  if (!localPath) {
    return NextResponse.json(
      { error: "Le fichier n'est pas géré par le stockage sécurisé." },
      { status: 400 },
    );
  }

  try {
    const localFile = await readFile(localPath);
    return new NextResponse(localFile, {
      status: 200,
      headers: {
        "Content-Type": getPreviewContentType(resource.fileType, resource.fileUrl),
        "Content-Disposition": "inline",
        "Cache-Control": "private, max-age=300",
        "X-Content-Type-Options": "nosniff",
        "Cross-Origin-Resource-Policy": "same-origin",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Impossible de lire le fichier demandé." },
      { status: 500 },
    );
  }
}

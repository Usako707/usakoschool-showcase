import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { getRequestSession } from "@/lib/auth/request-session";
import { prisma } from "@/lib/db";
import { parseIdToBigInt } from "@/lib/student-profiles";

const querySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

function canAccessTeacherResources(role: "teacher" | "parent" | "admin") {
  return role === "teacher" || role === "parent" || role === "admin";
}

export async function GET(request: NextRequest) {
  const session = await getRequestSession(request);

  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  if (!canAccessTeacherResources(session.role)) {
    return NextResponse.json({ error: "Accès réservé aux comptes enseignant." }, { status: 403 });
  }

  const userId = parseIdToBigInt(session.sub);

  if (!userId) {
    return NextResponse.json({ error: "Session invalide." }, { status: 401 });
  }

  const parsedQuery = querySchema.safeParse({
    limit: request.nextUrl.searchParams.get("limit") ?? undefined,
  });

  if (!parsedQuery.success) {
    return NextResponse.json(
      { error: "Filtres invalides.", details: parsedQuery.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const downloadRows = await prisma.resourceDownload.findMany({
      where: { userId },
      orderBy: { downloadedAt: "desc" },
      take: parsedQuery.data.limit ?? 30,
      select: {
        id: true,
        downloadedAt: true,
        resourceId: true,
      },
    });

    if (downloadRows.length === 0) {
      return NextResponse.json({ downloads: [] });
    }

    const resourceIds = [...new Set(downloadRows.map((row) => row.resourceId.toString()))].map((id) =>
      BigInt(id),
    );

    const resources = await prisma.resource.findMany({
      where: {
        id: { in: resourceIds },
      },
      select: {
        id: true,
        title: true,
        level: true,
        subject: true,
        theme: true,
        fileType: true,
        fileUrl: true,
        slug: true,
      },
    });

    const resourcesById = new Map(resources.map((resource) => [resource.id.toString(), resource]));

    return NextResponse.json({
      downloads: downloadRows
        .map((download) => {
          const resource = resourcesById.get(download.resourceId.toString());

          if (!resource) {
            return null;
          }

          return {
            id: download.id.toString(),
            downloadedAt: download.downloadedAt,
            resource: {
              id: resource.id.toString(),
              title: resource.title,
              level: resource.level,
              subject: resource.subject,
              theme: resource.theme,
              fileType: resource.fileType,
              fileUrl: resource.fileUrl,
              slug: resource.slug,
            },
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null),
    });
  } catch {
    return NextResponse.json(
      {
        error:
          "Impossible de charger l'historique des téléchargements. Vérifie la base (table resource_downloads).",
      },
      { status: 500 },
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { getRequestSession } from "@/lib/auth/request-session";
import { prisma } from "@/lib/db";
import { runPackMutation } from "@/lib/packs/catalogue-fork";
import { parseIdToBigInt } from "@/lib/student-profiles";
import {
  findSiteGalleryImageForLabelSync,
  listSiteGalleryImages,
  type SiteGalleryImage,
} from "@/lib/site-gallery";
import { API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";

const updatePackSchema = z.object({
  title: z.string().trim().min(3).max(180).optional(),
  description: z.string().trim().max(4000).optional().nullable(),
  level: z.enum(["Maternelle", "CP", "CE1", "CE2", "Mixte"]).optional(),
  subject: z.string().trim().min(1).max(120).optional(),
  theme: z.enum(["Fantasy", "General"]).optional(),
  status: z.enum(["draft", "review", "published", "archived"]).optional(),
});

function canAccessTeacherPacks(role: "teacher" | "parent" | "admin") {
  return role === "teacher" || role === "parent" || role === "admin";
}

function canManagePack(
  role: "teacher" | "parent" | "admin",
  ownerId: bigint,
  currentUserId: bigint,
) {
  return role === "admin" || ownerId === currentUserId;
}

function canViewPack(
  role: "teacher" | "parent" | "admin",
  ownerId: bigint,
  currentUserId: bigint,
  isReadyMade: boolean,
  status: "draft" | "review" | "published" | "archived",
) {
  if (canManagePack(role, ownerId, currentUserId)) {
    return true;
  }
  // Teachers can open published ready-made packs to export / reuse.
  return isReadyMade && status === "published";
}

function toPackDetailPayload(
  pack: {
    id: bigint;
    slug: string;
    title: string;
    description: string | null;
    level: "Maternelle" | "CP" | "CE1" | "CE2" | "Mixte";
    subject: string;
    theme: "Fantasy" | "General";
    status: "draft" | "review" | "published" | "archived";
    isReadyMade: boolean;
    publishedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    createdBy: bigint;
    forkedFrom: { id: bigint; title: string } | null;
    author: {
      id: bigint;
      email: string;
      firstName: string | null;
      lastName: string | null;
    };
    items: Array<{
      id: bigint;
      label: string;
      phonetic: string | null;
      hint: string | null;
      sortOrder: number;
      createdAt: Date;
      updatedAt: Date;
      assets: Array<{
        id: bigint;
        imageUrl: string;
        source: "upload" | "ai";
        status: "draft" | "approved" | "rejected";
        createdAt: Date;
      }>;
      _count: { assets: number };
    }>;
  },
  galleryImages: SiteGalleryImage[] = [],
) {
  return {
    id: pack.id.toString(),
    slug: pack.slug,
    title: pack.title,
    description: pack.description,
    level: pack.level,
    subject: pack.subject,
    theme: pack.theme,
    status: pack.status,
    isReadyMade: pack.isReadyMade,
    forkedFrom: pack.forkedFrom
      ? { id: pack.forkedFrom.id.toString(), title: pack.forkedFrom.title }
      : null,
    publishedAt: pack.publishedAt,
    createdAt: pack.createdAt,
    updatedAt: pack.updatedAt,
    createdBy: pack.createdBy.toString(),
    author: {
      id: pack.author.id.toString(),
      email: pack.author.email,
      firstName: pack.author.firstName,
      lastName: pack.author.lastName,
    },
    itemCount: pack.items.length,
    items: pack.items.map((item) => {
      const selectedAsset = item.assets.find((asset) => asset.status === "approved") ?? null;

      return {
        id: item.id.toString(),
        label: item.label,
        phonetic: item.phonetic,
        hint: item.hint,
        sortOrder: item.sortOrder,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        assetCount: item._count.assets,
        selectedAssetId: selectedAsset?.id.toString() ?? null,
        selectedImageUrl: selectedAsset?.imageUrl ?? null,
        selectedImageSource: selectedAsset?.source ?? null,
        catalogOriginalUrl:
          findSiteGalleryImageForLabelSync(item.label, galleryImages)?.imageUrl ?? null,
        assets: item.assets.map((asset) => ({
          id: asset.id.toString(),
          imageUrl: asset.imageUrl,
          source: asset.source,
          status: asset.status,
          createdAt: asset.createdAt,
        })),
      };
    }),
  };
}

async function loadPackContext(
  request: NextRequest,
  context: { params: Promise<{ packId: string }> },
  mode: "view" | "manage" = "manage",
) {
  const session = await getRequestSession(request);

  if (!session) {
    return { error: NextResponse.json({ error: "Non authentifié." }, { status: 401 }) };
  }

  if (!canAccessTeacherPacks(session.role)) {
    return {
      error: NextResponse.json({ error: "Accès réservé aux comptes enseignant." }, { status: 403 }),
    };
  }

  const userId = parseIdToBigInt(session.sub);
  if (!userId) {
    return { error: NextResponse.json({ error: "Session invalide." }, { status: 401 }) };
  }

  const { packId: rawPackId } = await context.params;
  const packId = parseIdToBigInt(rawPackId);

  if (!packId) {
    return { error: NextResponse.json({ error: "Identifiant pack invalide." }, { status: 400 }) };
  }

  const pack = await prisma.lexiconPack.findUnique({
    where: { id: packId },
    select: {
      id: true,
      slug: true,
      title: true,
      description: true,
      level: true,
      subject: true,
      theme: true,
      status: true,
      isReadyMade: true,
      publishedAt: true,
      createdAt: true,
      updatedAt: true,
      createdBy: true,
      forkedFrom: {
        select: {
          id: true,
          title: true,
        },
      },
      author: {
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
        },
      },
      items: {
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        select: {
          id: true,
          label: true,
          phonetic: true,
          hint: true,
          sortOrder: true,
          createdAt: true,
          updatedAt: true,
          assets: {
            orderBy: [{ createdAt: "desc" }],
            take: 8,
            select: {
              id: true,
              imageUrl: true,
              source: true,
              status: true,
              createdAt: true,
            },
          },
          _count: {
            select: {
              assets: true,
            },
          },
        },
      },
    },
  });

  if (!pack) {
    return { error: NextResponse.json({ error: "Pack introuvable." }, { status: 404 }) };
  }

  const allowed =
    mode === "view"
      ? canViewPack(session.role, pack.createdBy, userId, pack.isReadyMade, pack.status)
      : canManagePack(session.role, pack.createdBy, userId);

  if (!allowed) {
    return {
      error: NextResponse.json({ error: "Action non autorisée sur ce pack." }, { status: 403 }),
    };
  }

  return { session, userId, pack };
}

export async function GET(request: NextRequest, context: { params: Promise<{ packId: string }> }) {
  const authContext = await loadPackContext(request, context, "view");
  if ("error" in authContext) {
    return authContext.error;
  }

  const galleryImages = await listSiteGalleryImages();

  return NextResponse.json({
    pack: toPackDetailPayload(authContext.pack, galleryImages),
  });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ packId: string }> },
) {
  const authContext = await loadPackContext(request, context, "view");
  if ("error" in authContext) {
    return authContext.error;
  }

  const parsedBody = updatePackSchema.safeParse(await readJsonOrNull(request, API_JSON_MAX_BYTES));

  if (!parsedBody.success) {
    return NextResponse.json(
      { error: "Données invalides.", details: parsedBody.error.flatten() },
      { status: 400 },
    );
  }

  const body = parsedBody.data;
  if (Object.keys(body).length === 0) {
    return NextResponse.json({ error: "Aucune modification demandée." }, { status: 400 });
  }

  const outcome = await runPackMutation({
    packId: authContext.pack.id,
    userId: authContext.userId,
    role: authContext.session.role,
    mutate: async ({ db, packId, forked, source }) => {
      const nextStatus = body.status ?? source.status;
      const applyStatus = body.status !== undefined && (!forked || body.status !== source.status);
      const applyTitle = body.title !== undefined && (!forked || body.title !== source.title);
      const nextDescription =
        body.description === undefined ? undefined : body.description?.trim() || null;
      const applyDescription =
        body.description !== undefined &&
        (!forked || nextDescription !== (source.description ?? null));

      return db.lexiconPack.update({
        where: { id: packId },
        data: {
          title: applyTitle ? body.title : undefined,
          description: applyDescription ? nextDescription : undefined,
          level: body.level,
          subject: body.subject,
          theme: body.theme,
          status: applyStatus ? body.status : undefined,
          publishedAt: !applyStatus
            ? undefined
            : nextStatus === "published"
              ? forked
                ? new Date()
                : (source.publishedAt ?? new Date())
              : null,
        },
        select: {
          id: true,
          slug: true,
          title: true,
          description: true,
          level: true,
          subject: true,
          theme: true,
          status: true,
          isReadyMade: true,
          publishedAt: true,
          createdAt: true,
          updatedAt: true,
          createdBy: true,
          forkedFrom: {
            select: {
              id: true,
              title: true,
            },
          },
          author: {
            select: {
              id: true,
              email: true,
              firstName: true,
              lastName: true,
            },
          },
          items: {
            orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
            select: {
              id: true,
              label: true,
              phonetic: true,
              hint: true,
              sortOrder: true,
              createdAt: true,
              updatedAt: true,
              assets: {
                orderBy: [{ createdAt: "desc" }],
                take: 8,
                select: {
                  id: true,
                  imageUrl: true,
                  source: true,
                  status: true,
                  createdAt: true,
                },
              },
              _count: {
                select: { assets: true },
              },
            },
          },
        },
      });
    },
  });

  if ("error" in outcome) {
    return outcome.error;
  }

  const galleryImages = await listSiteGalleryImages();

  return NextResponse.json({
    pack: toPackDetailPayload(outcome.value, galleryImages),
    fork: outcome.fork
      ? { ...outcome.fork, title: outcome.value.title, packId: outcome.value.id.toString() }
      : null,
  });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ packId: string }> },
) {
  const authContext = await loadPackContext(request, context);
  if ("error" in authContext) {
    return authContext.error;
  }

  const { pack, session } = authContext;
  if (pack.isReadyMade && session.role !== "admin") {
    return NextResponse.json(
      { error: "Les packs prêts du catalogue ne peuvent pas être supprimés." },
      { status: 403 },
    );
  }
  await prisma.lexiconPack.delete({ where: { id: pack.id } });

  return NextResponse.json({
    deleted: true,
    packId: pack.id.toString(),
    title: pack.title,
  });
}

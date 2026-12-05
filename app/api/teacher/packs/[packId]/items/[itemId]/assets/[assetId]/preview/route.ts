import { readFile } from "node:fs/promises";
import path from "node:path";

import { NextRequest, NextResponse } from "next/server";

import { getRequestSession } from "@/lib/auth/request-session";
import { prisma } from "@/lib/db";
import { preparePrintImage } from "@/lib/images/print-image";
import { inferManagedResourceFileType } from "@/lib/resource-file-storage";
import {
  inferLexiconImageContentType,
  isSiteGalleryFileUrl,
  resolveLexiconImagePath,
} from "@/lib/site-gallery";
import { parseIdToBigInt } from "@/lib/student-profiles";

export const runtime = "nodejs";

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

type RouteParams = {
  packId: string;
  itemId: string;
  assetId: string;
};

export async function GET(request: NextRequest, context: { params: Promise<RouteParams> }) {
  const session = await getRequestSession(request);

  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  if (!canAccessTeacherPacks(session.role)) {
    return NextResponse.json({ error: "Accès réservé aux comptes enseignant." }, { status: 403 });
  }

  const userId = parseIdToBigInt(session.sub);
  if (!userId) {
    return NextResponse.json({ error: "Session invalide." }, { status: 401 });
  }

  const { packId: rawPackId, itemId: rawItemId, assetId: rawAssetId } = await context.params;
  const packId = parseIdToBigInt(rawPackId);
  const itemId = parseIdToBigInt(rawItemId);
  const assetId = parseIdToBigInt(rawAssetId);

  if (!packId || !itemId || !assetId) {
    return NextResponse.json({ error: "Identifiants invalides." }, { status: 400 });
  }

  const asset = await prisma.lexiconAsset.findFirst({
    where: {
      id: assetId,
      itemId,
    },
    select: {
      id: true,
      imageUrl: true,
      item: {
        select: {
          id: true,
          packId: true,
          pack: {
            select: {
              createdBy: true,
              isReadyMade: true,
              status: true,
            },
          },
        },
      },
    },
  });

  if (!asset || asset.item.packId !== packId) {
    return NextResponse.json({ error: "Asset introuvable pour cet item." }, { status: 404 });
  }

  const canPreview =
    canManagePack(session.role, asset.item.pack.createdBy, userId) ||
    (asset.item.pack.isReadyMade && asset.item.pack.status === "published");

  if (!canPreview) {
    return NextResponse.json({ error: "Action non autorisée sur ce pack." }, { status: 403 });
  }

  const isGallery = isSiteGalleryFileUrl(asset.imageUrl);
  if (!isGallery && inferManagedResourceFileType(asset.imageUrl) !== "image") {
    return NextResponse.json({ error: "Le fichier associé n'est pas une image." }, { status: 400 });
  }

  const localPath = resolveLexiconImagePath(asset.imageUrl);
  if (!localPath) {
    return NextResponse.json(
      { error: "Image introuvable (stockage ou galerie)." },
      { status: 400 },
    );
  }

  let bytes: Buffer;
  let contentType = inferLexiconImageContentType(asset.imageUrl);
  try {
    const thumb = await preparePrintImage(localPath, { maxEdge: 256, quality: 75 });
    bytes = Buffer.from(thumb.file);
    contentType = thumb.mimeType;
  } catch {
    try {
      bytes = await readFile(localPath);
    } catch {
      return NextResponse.json({ error: "Impossible de lire l'image." }, { status: 500 });
    }
  }

  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);

  return new NextResponse(new Uint8Array(copy), {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": "inline",
      "Cache-Control": "private, no-store, max-age=0",
      Pragma: "no-cache",
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
}

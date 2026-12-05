import { access } from "node:fs/promises";

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { getRequestSession } from "@/lib/auth/request-session";
import { runPackMutation } from "@/lib/packs/catalogue-fork";
import { isManagedResourceFileUrl } from "@/lib/resource-file-storage";
import {
  isLexiconImageFile,
  isSiteGalleryFileUrl,
  resolveSiteGalleryPath,
} from "@/lib/site-gallery";
import { parseIdToBigInt } from "@/lib/student-profiles";
import { claimManagedUpload } from "@/lib/upload-quota-store";
import { API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";

export const runtime = "nodejs";

const createAssetSchema = z.object({
  imageUrl: z.string().trim().min(1).max(255),
  source: z.enum(["upload", "ai"]).default("upload"),
  prompt: z.string().trim().max(4000).optional().nullable(),
});

function canAccessTeacherPacks(role: "teacher" | "parent" | "admin") {
  return role === "teacher" || role === "parent" || role === "admin";
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ packId: string; itemId: string }> },
) {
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

  const { packId: rawPackId, itemId: rawItemId } = await context.params;
  const packId = parseIdToBigInt(rawPackId);
  const itemId = parseIdToBigInt(rawItemId);

  if (!packId || !itemId) {
    return NextResponse.json({ error: "Identifiants invalides." }, { status: 400 });
  }

  const parsedBody = createAssetSchema.safeParse(await readJsonOrNull(request, API_JSON_MAX_BYTES));
  if (!parsedBody.success) {
    return NextResponse.json(
      { error: "Données invalides.", details: parsedBody.error.flatten() },
      { status: 400 },
    );
  }

  const body = parsedBody.data;
  const imageUrl = body.imageUrl.trim();

  const isGalleryImage = isSiteGalleryFileUrl(imageUrl);
  const isPrivateUpload = isManagedResourceFileUrl(imageUrl);

  if (!isGalleryImage && !isPrivateUpload) {
    return NextResponse.json(
      { error: "L'image doit provenir de l'upload sécurisé ou de la galerie du site." },
      { status: 400 },
    );
  }

  if (isGalleryImage) {
    const galleryPath = resolveSiteGalleryPath(imageUrl);
    if (!isLexiconImageFile(imageUrl) || !galleryPath) {
      return NextResponse.json(
        { error: "Image de galerie introuvable ou invalide." },
        { status: 400 },
      );
    }
    try {
      await access(galleryPath);
    } catch {
      return NextResponse.json(
        { error: "Image de galerie introuvable sur le serveur." },
        { status: 404 },
      );
    }
  } else if (!isLexiconImageFile(imageUrl)) {
    return NextResponse.json(
      { error: "Le fichier sélectionné n'est pas une image valide." },
      { status: 400 },
    );
  }

  if (isPrivateUpload) {
    const reserved = await claimManagedUpload(userId, imageUrl);
    if (!reserved.ok) {
      return NextResponse.json(
        { error: reserved.error, code: reserved.code },
        { status: reserved.status },
      );
    }
  }

  const outcome = await runPackMutation({
    packId,
    userId,
    role: session.role,
    itemId,
    mutate: async ({ db, itemId: targetItemId }) => {
      const resolvedItemId = targetItemId ?? itemId;
      await db.lexiconAsset.updateMany({
        where: {
          itemId: resolvedItemId,
          status: "approved",
        },
        data: {
          status: "draft",
        },
      });

      return db.lexiconAsset.create({
        data: {
          itemId: resolvedItemId,
          source: body.source,
          status: "approved",
          imageUrl,
          prompt: body.prompt?.trim() || null,
          createdBy: userId,
        },
        select: {
          id: true,
          itemId: true,
          imageUrl: true,
          source: true,
          status: true,
          prompt: true,
          createdAt: true,
        },
      });
    },
  });

  if ("error" in outcome) {
    return outcome.error;
  }

  const createdAsset = outcome.value;

  return NextResponse.json(
    {
      asset: {
        id: createdAsset.id.toString(),
        itemId: createdAsset.itemId.toString(),
        imageUrl: createdAsset.imageUrl,
        source: createdAsset.source,
        status: createdAsset.status,
        prompt: createdAsset.prompt,
        createdAt: createdAsset.createdAt,
      },
      fork: outcome.fork,
    },
    { status: 201 },
  );
}

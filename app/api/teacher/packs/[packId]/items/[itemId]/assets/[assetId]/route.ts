import { rm } from "node:fs/promises";

import { NextRequest, NextResponse } from "next/server";

import { getRequestSession } from "@/lib/auth/request-session";
import { runPackMutation } from "@/lib/packs/catalogue-fork";
import { resolveManagedResourcePath } from "@/lib/resource-file-storage";
import { isSiteGalleryFileUrl } from "@/lib/site-gallery";
import { parseIdToBigInt } from "@/lib/student-profiles";
import { releaseStoredUpload } from "@/lib/upload-quota-store";

export const runtime = "nodejs";

function canAccessTeacherPacks(role: "teacher" | "parent" | "admin") {
  return role === "teacher" || role === "parent" || role === "admin";
}

type RouteParams = {
  packId: string;
  itemId: string;
  assetId: string;
};

export async function DELETE(request: NextRequest, context: { params: Promise<RouteParams> }) {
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

  const outcome = await runPackMutation({
    packId,
    userId,
    role: session.role,
    itemId,
    assetId,
    mutate: async ({ db, itemId: targetItemId, assetId: targetAssetId }) => {
      const existingAsset = await db.lexiconAsset.findFirst({
        where: {
          id: targetAssetId ?? assetId,
          itemId: targetItemId ?? itemId,
        },
        select: {
          id: true,
          imageUrl: true,
        },
      });

      if (!existingAsset) {
        return null;
      }

      await db.lexiconAsset.delete({
        where: { id: existingAsset.id },
      });

      const [lexiconAssetReferences, resourceReferences, forumReferences] = await Promise.all([
        db.lexiconAsset.count({
          where: {
            imageUrl: existingAsset.imageUrl,
          },
        }),
        db.resource.count({
          where: {
            fileUrl: existingAsset.imageUrl,
          },
        }),
        db.forumTopic.count({
          where: {
            attachmentUrl: existingAsset.imageUrl,
          },
        }),
      ]);

      return {
        id: existingAsset.id,
        imageUrl: existingAsset.imageUrl,
        referencesLeft: lexiconAssetReferences + resourceReferences + forumReferences,
      };
    },
  });

  if ("error" in outcome) {
    return outcome.error;
  }

  const deletedAsset = outcome.value;

  if (!deletedAsset) {
    return NextResponse.json({ error: "Asset introuvable pour cet item." }, { status: 404 });
  }

  let fileDeleted = false;
  let fileDeleteReason:
    | "deleted"
    | "still_referenced"
    | "not_managed"
    | "delete_failed"
    | "catalog_protected" = "deleted";

  if (deletedAsset.referencesLeft > 0) {
    fileDeleteReason = "still_referenced";
  } else if (isSiteGalleryFileUrl(deletedAsset.imageUrl)) {
    // Never delete shared catalogue assets under public/assets/packs/
    fileDeleteReason = "catalog_protected";
  } else {
    const localPath = resolveManagedResourcePath(deletedAsset.imageUrl);
    if (!localPath) {
      fileDeleteReason = "not_managed";
    } else {
      try {
        await rm(localPath, { force: true });
        fileDeleted = true;
        await releaseStoredUpload(deletedAsset.imageUrl).catch(() => {});
      } catch {
        fileDeleteReason = "delete_failed";
      }
    }
  }

  return NextResponse.json({
    deleted: true,
    assetId: deletedAsset.id.toString(),
    fileDeleted,
    fileDeleteReason,
    referencesLeft: deletedAsset.referencesLeft,
    fork: outcome.fork,
  });
}

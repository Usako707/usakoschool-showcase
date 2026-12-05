// Dépendances serveur de l'export PDF : base de données, disque et sharp.
// Les règles (Premium, validation) sont dans lib/fiches/render.ts.

import { readFile } from "node:fs/promises";
import path from "node:path";

import sharp from "sharp";

import { teacherFicheEntitlements } from "@/lib/fiches/access";
import { renderFichePdf, type RenderDeps, type RenderResult } from "@/lib/fiches/render";
import { preparePrintImage } from "@/lib/images/print-image";
import { CATALOGUE_ASSET_PREFIX } from "@/lib/catalogue-assets";
import { userHasEffectivePremium } from "@/lib/premium/store";
import { resolveSiteGalleryPath } from "@/lib/site-gallery";
import { isTeacherImageUrl } from "@/lib/teacher-images/format";
import { loadTeacherImageAccess, readStoredTeacherImage } from "@/lib/teacher-images/store";

let fontBytes: Promise<Uint8Array> | null = null;

function cursiveFont(): Promise<Uint8Array> {
  if (!fontBytes) {
    fontBytes = readFile(path.resolve(process.cwd(), "public", "fonts", "Marelle-Regular.ttf"))
      .then((buffer) => new Uint8Array(buffer))
      .catch((error: unknown) => {
        fontBytes = null;
        throw error;
      });
  }
  return fontBytes;
}

function dataUrl(mime: string, bytes: Uint8Array): string {
  return `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
}

async function loadOne(userId: bigint, url: string): Promise<string | null> {
  try {
    if (url.startsWith(CATALOGUE_ASSET_PREFIX)) {
      const filePath = resolveSiteGalleryPath(url);
      if (!filePath) return null;
      const image = await preparePrintImage(filePath);
      return dataUrl(image.mimeType, image.file);
    }
    if (isTeacherImageUrl(url)) {
      const id = url.slice("/api/teacher/images/".length);
      // Seule une image de la personne connectée est lue (propriété vérifiée).
      const result = await readStoredTeacherImage(userId, id);
      if ("error" in result) return null;
      const png = await sharp(result.image.bytes, { failOn: "none", animated: false })
        .rotate()
        .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
        .png()
        .toBuffer();
      return dataUrl("image/png", png);
    }
  } catch {
    return null;
  }
  // Toute autre adresse est ignorée : le serveur ne va jamais chercher une URL externe.
  return null;
}

export async function renderFichePdfForUser(userId: bigint, raw: unknown): Promise<RenderResult> {
  try {
    const premium = await userHasEffectivePremium(userId);
    const deps: RenderDeps = {
      entitlements: teacherFicheEntitlements(premium),
      imageAccess: (ids) => loadTeacherImageAccess(userId, ids),
      async loadImages(urls) {
        const unique = [...new Set(urls.filter((url) => url.length > 0))];
        const entries = await Promise.all(
          unique.map(async (url) => [url, await loadOne(userId, url)] as const),
        );
        const images: Record<string, string> = {};
        for (const [url, data] of entries) {
          if (data) images[url] = data;
        }
        return images;
      },
      cursiveFont,
    };
    return await renderFichePdf(raw, deps);
  } catch {
    // Panne de base de données ou de disque : une réponse JSON claire, sans détail technique.
    return {
      ok: false,
      error: "Le PDF n'a pas pu être préparé. Réessaie dans un instant.",
      status: 500,
    };
  }
}

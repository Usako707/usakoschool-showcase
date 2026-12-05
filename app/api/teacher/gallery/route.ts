import { NextRequest, NextResponse } from "next/server";

import { getRequestSession } from "@/lib/auth/request-session";
import {
  filterSiteGalleryImages,
  listSiteGalleryImages,
  summarizeSiteGalleryPacks,
} from "@/lib/site-gallery";

export const runtime = "nodejs";

function canAccessTeacherPacks(role: "teacher" | "parent" | "admin") {
  return role === "teacher" || role === "parent" || role === "admin";
}

/**
 * Shared site/catalogue image pool for teachers.
 * Returns only files under public/assets/packs/**. Never private uploads.
 * Optional `?packKey=` keeps a single theme (folder key: emotions, formes, ...).
 * `packs` always lists every theme that has images, so the UI can render chips.
 */
export async function GET(request: NextRequest) {
  const session = await getRequestSession(request);

  if (!session) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  if (!canAccessTeacherPacks(session.role)) {
    return NextResponse.json({ error: "Accès réservé aux comptes enseignant." }, { status: 403 });
  }

  const packKey = request.nextUrl.searchParams.get("packKey");
  const allImages = await listSiteGalleryImages();
  const images = filterSiteGalleryImages(allImages, packKey);

  return NextResponse.json({
    images,
    count: images.length,
    packKey: packKey?.trim() || null,
    packs: summarizeSiteGalleryPacks(allImages),
  });
}

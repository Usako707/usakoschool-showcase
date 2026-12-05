import { NextRequest, NextResponse } from "next/server";

import { readTeacherStorage } from "@/lib/upload-quota-store";
import { requireAtelierUser } from "@/lib/teacher-access";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const auth = await requireAtelierUser(request);

  if ("error" in auth) {
    return auth.error;
  }

  try {
    const storage = await readTeacherStorage(auth.userId);
    if (!storage) {
      return NextResponse.json({ error: "Compte introuvable." }, { status: 404 });
    }

    return NextResponse.json(storage);
  } catch (error) {
    console.error("[quota] lecture impossible", error);
    return NextResponse.json(
      { error: "Impossible de lire l'espace de fichiers." },
      { status: 500 },
    );
  }
}

import bcrypt from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";

import { deleteUserAccount } from "@/lib/account-deletion";
import { clearAuthCookie } from "@/lib/auth/cookies";
import { getRequestSession } from "@/lib/auth/request-session";
import { prisma } from "@/lib/db";
import { exceedsDeclaredBodySize, API_JSON_MAX_BYTES, readJsonOrNull } from "@/lib/http/body-size";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Suppression du compte connecté. Il faut redonner son mot de passe et
// confirmer explicitement : rien n'est supprimé sur un simple clic.
export async function POST(request: NextRequest) {
  const session = await getRequestSession(request);
  if (!session || !/^\d{1,19}$/.test(session.sub)) {
    return NextResponse.json({ error: "Connecte-toi pour supprimer ton compte." }, { status: 401 });
  }
  if (exceedsDeclaredBodySize(request, 16 * 1024)) {
    return NextResponse.json({ error: "Requête trop volumineuse." }, { status: 413 });
  }

  const body = (await readJsonOrNull(request, API_JSON_MAX_BYTES)) as {
    motDePasse?: unknown;
    confirmation?: unknown;
  } | null;
  const password = typeof body?.motDePasse === "string" ? body.motDePasse : "";
  if (body?.confirmation !== true) {
    return NextResponse.json(
      { error: "Coche la case pour confirmer la suppression." },
      { status: 400 },
    );
  }
  if (!password || password.length > 128) {
    return NextResponse.json({ error: "Indique ton mot de passe." }, { status: 400 });
  }

  const userId = BigInt(session.sub);
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { passwordHash: true },
  });
  if (!user) {
    const gone = NextResponse.json({ error: "Ce compte n'existe plus." }, { status: 404 });
    clearAuthCookie(gone);
    return gone;
  }
  if (!(await bcrypt.compare(password, user.passwordHash))) {
    return NextResponse.json({ error: "Mot de passe incorrect." }, { status: 403 });
  }

  try {
    const result = await deleteUserAccount(userId);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Suppression du compte impossible");
    return NextResponse.json(
      { error: "La suppression n'a pas pu aboutir. Réessaie dans un instant." },
      { status: 500 },
    );
  }

  const response = NextResponse.json({ deleted: true });
  clearAuthCookie(response);
  return response;
}

import { NextRequest, NextResponse } from "next/server";

import {
  canAccessTeacherArea,
  canManageOwnedResource,
  canUseTeacherNetwork,
  type AccountRole,
} from "@/lib/access-policy";
import { getRequestSession } from "@/lib/auth/request-session";
import { SessionPayload } from "@/lib/auth/session";
import { parseIdToBigInt } from "@/lib/student-profiles";

export {
  canAccessTeacherArea,
  canManageOwnedResource,
  canUseTeacherNetwork,
  type AccountRole,
} from "@/lib/access-policy";

async function requireRole(
  request: NextRequest,
  allowed: (role: AccountRole) => boolean,
  forbiddenMessage: string,
): Promise<{ error: NextResponse } | { session: SessionPayload; userId: bigint }> {
  const session = await getRequestSession(request);

  if (!session) {
    return { error: NextResponse.json({ error: "Non authentifié." }, { status: 401 }) };
  }

  if (!allowed(session.role)) {
    return {
      error: NextResponse.json({ error: forbiddenMessage }, { status: 403 }),
    };
  }

  const userId = parseIdToBigInt(session.sub);

  if (!userId) {
    return { error: NextResponse.json({ error: "Session invalide." }, { status: 401 }) };
  }

  return { session, userId };
}

export async function requireAtelierUser(request: NextRequest) {
  return requireRole(request, canAccessTeacherArea, "Connecte-toi pour accéder à ton atelier.");
}

// Conservé pour le réseau enseignant (partage, contacts, vérification).
export async function requireTeacherUser(request: NextRequest) {
  return requireRole(request, canUseTeacherNetwork, "Accès réservé aux comptes enseignant.");
}

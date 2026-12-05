import { NextRequest, NextResponse } from "next/server";

import { clearAuthCookie } from "@/lib/auth/cookies";
import { getRequestSession } from "@/lib/auth/request-session";
import { revokeAllSessions } from "@/lib/auth/session-db";

// Déconnexion : efface le cookie et révoque le jeton côté serveur
// (session_version + 1). Un jeton copié ou volé ne sert plus à rien.
// Conséquence : la déconnexion ferme la session sur tous les appareils.
export async function POST(request: NextRequest) {
  const session = await getRequestSession(request);
  if (session) {
    await revokeAllSessions(BigInt(session.sub)).catch((error) => {
      console.error(error instanceof Error ? error.message : "Révocation de session impossible");
    });
  }

  const response = NextResponse.json({ message: "Déconnexion réussie." });
  clearAuthCookie(response);
  return response;
}

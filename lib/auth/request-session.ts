import { NextRequest } from "next/server";

import { AUTH_COOKIE_NAME } from "@/lib/auth/cookies";
import { SessionPayload, verifySessionToken } from "@/lib/auth/session";
import { confirmSessionWithDatabase } from "@/lib/auth/session-db";

// Session d'une requête API : jeton signé, puis confirmé en base
// (compte existant, session non révoquée, rôle à jour).
export async function getRequestSession(request: NextRequest): Promise<SessionPayload | null> {
  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;

  if (!token) {
    return null;
  }

  const session = await verifySessionToken(token);
  return session ? confirmSessionWithDatabase(session) : null;
}

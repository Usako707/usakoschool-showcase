import { cookies } from "next/headers";

import { AUTH_COOKIE_NAME } from "@/lib/auth/cookies";
import { type SessionPayload, verifySessionToken } from "@/lib/auth/session";
import { confirmSessionWithDatabase } from "@/lib/auth/session-db";

// Session de la personne connectée, lue dans une page serveur (rendu dynamique).
// Même contrôle en base que getRequestSession.
export async function getServerSession(): Promise<SessionPayload | null> {
  const token = (await cookies()).get(AUTH_COOKIE_NAME)?.value;
  if (!token) return null;
  const session = await verifySessionToken(token);
  return session ? confirmSessionWithDatabase(session) : null;
}

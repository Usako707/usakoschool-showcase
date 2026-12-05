import { prisma } from "@/lib/db";
import type { SessionPayload } from "@/lib/auth/session";

/**
 * Confirme un jeton déjà vérifié auprès de la base :
 * - le compte existe toujours (un compte supprimé n'a plus de session) ;
 * - sa session_version n'a pas changé (déconnexion ou révocation) ;
 * - le rôle et l'e-mail renvoyés sont ceux de la base, pas ceux du jeton
 *   (un rôle retiré prend effet tout de suite, pas au bout de 7 jours).
 */
export async function confirmSessionWithDatabase(
  session: SessionPayload,
): Promise<SessionPayload | null> {
  if (!/^\d{1,19}$/.test(session.sub)) {
    return null;
  }

  const user = await prisma.user.findUnique({
    where: { id: BigInt(session.sub) },
    select: { email: true, role: true, sessionVersion: true },
  });

  if (!user || user.sessionVersion !== session.sessionVersion) {
    return null;
  }

  return {
    sub: session.sub,
    email: user.email,
    role: user.role,
    sessionVersion: user.sessionVersion,
  };
}

/** Invalide toutes les sessions ouvertes du compte, sur tous les appareils. */
export async function revokeAllSessions(userId: bigint): Promise<void> {
  await prisma.user.updateMany({
    where: { id: userId },
    data: { sessionVersion: { increment: 1 } },
  });
}

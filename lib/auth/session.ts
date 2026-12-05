import { SignJWT, jwtVerify } from "jose";

export type SessionPayload = {
  sub: string;
  email: string;
  role: "teacher" | "parent" | "admin";
  /**
   * Copie de users.session_version au moment de la connexion. Si la valeur
   * en base a changé depuis (déconnexion, suppression, changement de rôle),
   * le jeton est refusé côté serveur (lib/auth/session-db.ts).
   * Les jetons d'avant ce champ valent 0, comme la valeur par défaut en base.
   */
  sessionVersion: number;
};

const getSecret = () => {
  const secret = process.env.AUTH_SECRET;

  if (!secret) {
    throw new Error("AUTH_SECRET is missing.");
  }

  return new TextEncoder().encode(secret);
};

export async function createSessionToken(
  payload: Omit<SessionPayload, "sessionVersion"> & { sessionVersion?: number },
): Promise<string> {
  return new SignJWT({
    email: payload.email,
    role: payload.role,
    sv: payload.sessionVersion ?? 0,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getSecret());
}

/**
 * Vérifie seulement la signature et l'expiration du jeton (sans base).
 * Suffit pour proxy.ts (redirections d'affichage). Les routes et pages qui
 * lisent ou modifient des données passent par getRequestSession /
 * getServerSession, qui vérifient aussi la base.
 */
export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecret(), { algorithms: ["HS256"] });
    const subject = payload.sub;
    const email = payload.email;
    const role = payload.role;
    const sv = payload.sv;

    if (
      typeof subject !== "string" ||
      typeof email !== "string" ||
      (role !== "teacher" && role !== "parent" && role !== "admin")
    ) {
      return null;
    }

    return {
      sub: subject,
      email,
      role,
      sessionVersion: typeof sv === "number" && Number.isInteger(sv) && sv >= 0 ? sv : 0,
    };
  } catch {
    return null;
  }
}

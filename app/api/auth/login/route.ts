import bcrypt from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";

import { setAuthCookie } from "@/lib/auth/cookies";
import { loginSchema } from "@/lib/auth/schemas";
import { createSessionToken } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { readJsonOrNull } from "@/lib/http/body-size";
import { getClientIp } from "@/lib/http/client-ip";
import { attachPurchasesToUser } from "@/lib/packs/ready-pdf-purchase-store";
import { checkRateLimit, recordRateLimit } from "@/lib/rate-limit";
import {
  REQUEST_LIMITS,
  clearRequestSlots,
  peekRequestSlot,
  takeRequestSlot,
  tooManyRequestsResponse,
} from "@/lib/http/request-limit";

// Hash bcrypt (coût 12) d'un mot de passe jetable : comparé quand l'adresse
// n'existe pas, pour que la réponse prenne le même temps qu'un vrai compte.
const DUMMY_PASSWORD_HASH = "$2b$12$/7xTzIxsjQft3WHM2L0WZOhFzzwk1ApkYAQcdlGOv6KR1Fzj1340y";

const LOGIN_BLOCKED_MESSAGE =
  "Trop d'essais de connexion. Patiente quelques minutes avant de réessayer, ou utilise « Mot de passe oublié ».";

export async function POST(request: NextRequest) {
  const parsed = loginSchema.safeParse(await readJsonOrNull(request, 16 * 1024));

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Données invalides.", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const { email, password } = parsed.data;
  const normalizedEmail = email.toLowerCase().trim();
  const ipAddress = getClientIp(request);

  // Limites en memoire, avant tout travail couteux (base, bcrypt) :
  // - 40 tentatives par 15 min et par connexion internet ;
  // - 8 echecs par 15 min pour un meme e-mail depuis une meme connexion.
  // Elles s'ajoutent aux quotas durables d'echecs ci-dessous (par compte et par IP).
  const attempts = takeRequestSlot(
    "login-attempts-ip",
    ipAddress,
    REQUEST_LIMITS.loginAttemptsByIp,
  );
  if (!attempts.ok)
    return tooManyRequestsResponse(attempts.retryAfterSeconds, LOGIN_BLOCKED_MESSAGE);
  const failureKey = `${ipAddress}|${normalizedEmail}`;
  const failures = peekRequestSlot(
    "login-failures-ip-email",
    failureKey,
    REQUEST_LIMITS.loginFailuresByIpEmail,
  );
  if (!failures.ok)
    return tooManyRequestsResponse(failures.retryAfterSeconds, LOGIN_BLOCKED_MESSAGE);

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  });

  const quota = await checkRateLimit({ action: "login_failure", ipAddress, userId: user?.id });
  if (!quota.ok) {
    return NextResponse.json({ error: quota.error }, { status: quota.status });
  }

  const isPasswordValid = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);

  if (!user || !isPasswordValid) {
    takeRequestSlot("login-failures-ip-email", failureKey, REQUEST_LIMITS.loginFailuresByIpEmail);
    await recordRateLimit(prisma, { action: "login_failure", ipAddress, userId: user?.id });
    return NextResponse.json({ error: "Email ou mot de passe invalide." }, { status: 401 });
  }

  clearRequestSlots("login-failures-ip-email", failureKey);

  const token = await createSessionToken({
    sub: user.id.toString(),
    email: user.email,
    role: user.role,
    sessionVersion: user.sessionVersion,
  });

  const response = NextResponse.json({
    user: {
      id: user.id.toString(),
      email: user.email,
      role: user.role,
    },
  });

  try {
    await attachPurchasesToUser(user.id, user.email);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Rattachement des achats impossible");
  }
  setAuthCookie(response, token);
  return response;
}

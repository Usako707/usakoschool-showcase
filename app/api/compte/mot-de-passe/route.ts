import bcrypt from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import {
  CURRENT_PASSWORD_WRONG_MESSAGE,
  SAME_PASSWORD_MESSAGE,
  changePassword,
} from "@/lib/auth/change-password";
import { changePasswordStore } from "@/lib/auth/change-password-store";
import { setAuthCookie } from "@/lib/auth/cookies";
import { PASSWORD_RULES_MESSAGE, passwordSchema } from "@/lib/auth/password-rules";
import { getRequestSession } from "@/lib/auth/request-session";
import { createSessionToken } from "@/lib/auth/session";
import { readJsonOrNull } from "@/lib/http/body-size";
import {
  REQUEST_LIMITS,
  peekRequestSlot,
  takeRequestSlot,
  tooManyRequestsResponse,
} from "@/lib/http/request-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const bodySchema = z.object({
  motDePasseActuel: z.string().min(1).max(128),
  nouveauMotDePasse: passwordSchema,
});

// Changer son mot de passe (connectee, avec le mot de passe actuel).
// Les autres appareils sont deconnectes ; celui-ci garde sa session.
export async function POST(request: NextRequest) {
  const session = await getRequestSession(request);
  if (!session || !/^\d{1,19}$/.test(session.sub)) {
    return NextResponse.json(
      { error: "Connecte-toi pour changer ton mot de passe." },
      { status: 401 },
    );
  }

  const userKey = session.sub;
  const blocked = peekRequestSlot(
    "change-password-failures",
    userKey,
    REQUEST_LIMITS.changePasswordFailuresByUser,
  );
  if (!blocked.ok) return tooManyRequestsResponse(blocked.retryAfterSeconds);

  const parsed = bodySchema.safeParse(await readJsonOrNull(request, 16 * 1024));
  if (!parsed.success) {
    return NextResponse.json({ error: PASSWORD_RULES_MESSAGE }, { status: 400 });
  }

  const result = await changePassword(
    {
      store: changePasswordStore,
      compare: (password, hash) => bcrypt.compare(password, hash),
      hashPassword: (password) => bcrypt.hash(password, 12),
    },
    BigInt(session.sub),
    parsed.data.motDePasseActuel,
    parsed.data.nouveauMotDePasse,
  );

  if (!result.ok) {
    if (result.reason === "wrong_current") {
      takeRequestSlot(
        "change-password-failures",
        userKey,
        REQUEST_LIMITS.changePasswordFailuresByUser,
      );
      return NextResponse.json({ error: CURRENT_PASSWORD_WRONG_MESSAGE }, { status: 403 });
    }
    if (result.reason === "same_password") {
      return NextResponse.json({ error: SAME_PASSWORD_MESSAGE }, { status: 400 });
    }
    return NextResponse.json({ error: "Ce compte n'existe plus." }, { status: 404 });
  }

  const response = NextResponse.json({
    message: "Ton mot de passe est changé. Les autres appareils ont été déconnectés.",
  });
  setAuthCookie(
    response,
    await createSessionToken({
      sub: session.sub,
      email: session.email,
      role: session.role,
      sessionVersion: result.sessionVersion,
    }),
  );
  return response;
}

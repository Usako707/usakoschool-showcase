import bcrypt from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { PASSWORD_RULES_MESSAGE, passwordSchema } from "@/lib/auth/password-rules";
import { RESET_LINK_INVALID_MESSAGE, completePasswordReset } from "@/lib/auth/password-reset";
import { passwordResetStore } from "@/lib/auth/password-reset-store";
import { readJsonOrNull } from "@/lib/http/body-size";
import { REQUEST_LIMITS, limitByIp } from "@/lib/http/request-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const bodySchema = z.object({ token: z.string().max(200), password: passwordSchema });

// Choisir un nouveau mot de passe avec le lien recu par e-mail.
// Toutes les sessions ouvertes du compte sont fermees (session_version + 1).
export async function POST(request: NextRequest) {
  const limited = limitByIp(request, "reset-password-ip", REQUEST_LIMITS.resetPasswordByIp);
  if (limited) return limited;

  const parsed = bodySchema.safeParse(await readJsonOrNull(request, 16 * 1024));
  if (!parsed.success) {
    return NextResponse.json({ error: PASSWORD_RULES_MESSAGE }, { status: 400 });
  }

  const result = await completePasswordReset(
    { store: passwordResetStore, hashPassword: (password) => bcrypt.hash(password, 12) },
    parsed.data.token,
    parsed.data.password,
  );
  if (!result.ok) {
    return NextResponse.json({ error: RESET_LINK_INVALID_MESSAGE }, { status: 400 });
  }
  return NextResponse.json({
    message: "Ton mot de passe est changé. Tu peux maintenant te connecter.",
  });
}

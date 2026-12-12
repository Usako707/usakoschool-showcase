import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { FORGOT_PASSWORD_NEUTRAL_MESSAGE, requestPasswordReset } from "@/lib/auth/password-reset";
import { passwordResetStore } from "@/lib/auth/password-reset-store";
import { readJsonOrNull } from "@/lib/http/body-size";
import { getClientIp } from "@/lib/http/client-ip";
import { REQUEST_LIMITS, takeRequestSlot, tooManyRequestsResponse } from "@/lib/http/request-limit";
import { siteUrlFromRequest } from "@/lib/http/site-url";
import { deliverMail } from "@/lib/mail";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const bodySchema = z.object({ email: z.email().max(191) });

// Mot de passe oublie : la reponse est la meme que le compte existe ou non.
// Le travail (base, e-mail) se fait apres la reponse, pour que le temps de
// reponse ne trahisse pas non plus l'existence du compte.
export async function POST(request: NextRequest) {
  const parsed = bodySchema.safeParse(await readJsonOrNull(request, 16 * 1024));
  if (!parsed.success) {
    return NextResponse.json({ error: "Indique une adresse e-mail valide." }, { status: 400 });
  }
  const email = parsed.data.email.toLowerCase().trim();

  // Limite par connexion internet : 429, sans rapport avec l'existence du compte.
  const ipCheck = takeRequestSlot(
    "forgot-password-ip",
    getClientIp(request),
    REQUEST_LIMITS.forgotPasswordByIp,
  );
  if (!ipCheck.ok) return tooManyRequestsResponse(ipCheck.retryAfterSeconds);

  // Limite par adresse : au-dela, on ne renvoie plus de lien, mais la reponse
  // reste la reponse neutre (personne ne peut inonder une boite mail).
  const emailCheck = takeRequestSlot(
    "forgot-password-email",
    email,
    REQUEST_LIMITS.forgotPasswordByEmail,
  );

  if (emailCheck.ok) {
    const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
    // En production le lien doit venir de NEXT_PUBLIC_SITE_URL, jamais de l'en-tete
    // Host de la requete (qui peut etre falsifie).
    const siteUrl =
      process.env.NODE_ENV === "production" && !configured ? null : siteUrlFromRequest(request);

    void requestPasswordReset({ store: passwordResetStore, sendMail: deliverMail, siteUrl }, email)
      .then((outcome) => {
        if (outcome === "mail_failed") {
          console.warn(
            "[mot-de-passe-oublie] E-mail non envoye : verifier SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM.",
          );
        } else if (outcome === "no_site_url") {
          console.warn("[mot-de-passe-oublie] NEXT_PUBLIC_SITE_URL est vide : aucun lien envoye.");
        }
      })
      .catch((error) => {
        console.error(
          "[mot-de-passe-oublie]",
          error instanceof Error ? error.message : "Demande impossible",
        );
      });
  }

  return NextResponse.json({ message: FORGOT_PASSWORD_NEUTRAL_MESSAGE });
}

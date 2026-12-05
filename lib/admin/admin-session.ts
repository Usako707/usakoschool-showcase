import { NextRequest, NextResponse } from "next/server";

import { getRequestSession } from "@/lib/auth/request-session";
import { getServerSession } from "@/lib/auth/server-session";
import { getClientIp } from "@/lib/http/client-ip";
import { siteUrlFromRequest } from "@/lib/http/site-url";
import { stagingBasicAuthResponse } from "@/lib/http/staging-auth";
import type { AdminActor } from "@/lib/admin/grant-store";

// Page serveur de l'administration : session confirmée en base, rôle admin.
export async function getAdminPageSession() {
  const session = await getServerSession();
  if (!session || session.role !== "admin" || !/^\d{1,19}$/.test(session.sub)) return null;
  return session;
}

// Route d'écriture de l'administration : rôle admin vérifié en base, corps JSON
// obligatoire et même origine (un formulaire d'un autre site ne peut pas l'appeler).
export async function requireAdminWrite(
  request: NextRequest,
): Promise<{ actor: AdminActor } | { denied: NextResponse }> {
  const staging = stagingBasicAuthResponse(request);
  if (staging) return { denied: staging };
  const session = await getRequestSession(request);
  if (!session || session.role !== "admin" || !/^\d{1,19}$/.test(session.sub)) {
    return {
      denied: NextResponse.json({ error: "Accès réservé aux administrateurs." }, { status: 403 }),
    };
  }
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("application/json")) {
    return { denied: NextResponse.json({ error: "Demande invalide." }, { status: 415 }) };
  }
  // Origine du navigateur : le site public (NEXT_PUBLIC_SITE_URL) ou l'hôte reçu.
  const origin = request.headers.get("origin");
  if (origin) {
    const allowed = new Set<string>();
    for (const value of [
      siteUrlFromRequest(request),
      request.headers.get("x-forwarded-host"),
      request.headers.get("host"),
    ]) {
      if (!value) continue;
      try {
        allowed.add(value.includes("://") ? new URL(value).host : value);
      } catch {
        // valeur ignorée
      }
    }
    let originHost = "";
    try {
      originHost = new URL(origin).host;
    } catch {
      originHost = "";
    }
    if (!originHost || !allowed.has(originHost)) {
      return { denied: NextResponse.json({ error: "Origine refusée." }, { status: 403 }) };
    }
  }
  return {
    actor: { id: BigInt(session.sub), email: session.email, ipAddress: getClientIp(request) },
  };
}

export async function requireAdminRead(request: NextRequest): Promise<NextResponse | null> {
  const staging = stagingBasicAuthResponse(request);
  if (staging) return staging;
  const session = await getRequestSession(request);
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Accès réservé aux administrateurs." }, { status: 403 });
  }
  return null;
}

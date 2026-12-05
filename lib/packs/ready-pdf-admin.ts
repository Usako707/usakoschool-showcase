import { NextRequest, NextResponse } from "next/server";

import { getRequestSession } from "@/lib/auth/request-session";
import { stagingBasicAuthResponse } from "@/lib/http/staging-auth";

// Même contrôle que les autres routes /api/admin : rôle admin obligatoire.
// Ces routes ne passent pas par proxy.ts (gros envois de PDF), donc le basic
// auth du site de test est vérifié ici.
export async function requireAdmin(request: NextRequest): Promise<NextResponse | null> {
  const staging = stagingBasicAuthResponse(request);
  if (staging) return staging;
  const session = await getRequestSession(request);
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Accès réservé aux administrateurs." }, { status: 403 });
  }
  return null;
}

export function parsePackId(raw: string): bigint | null {
  return /^\d{1,19}$/.test(raw) ? BigInt(raw) : null;
}

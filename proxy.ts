import { NextRequest, NextResponse } from "next/server";

import { AUTH_COOKIE_NAME } from "@/lib/auth/cookies";
import { verifySessionToken } from "@/lib/auth/session";
import { stagingBasicAuthResponse } from "@/lib/http/staging-auth";
import {
  canonicalLoginPath,
  isNextRscRequest,
  shouldRedirectLoggedInLoginPage,
  TEACHER_LOGIN_PATH,
} from "@/lib/login-path";

// Fichiers que l'optimiseur d'images et le navigateur chargent sans renvoyer
// le basic auth. /_next/image relit /assets/... en interne : un 401 texte
// devient un 400 "not a valid image". Les pages et /api restent protégées.
const STAGING_STATIC_EXACT = new Set([
  "/favicon.ico",
  "/icon.png",
  "/icon.svg",
  "/apple-icon.png",
  "/apple-touch-icon.png",
  "/apple-touch-icon-precomposed.png",
]);

function isStagingStaticAsset(pathname: string) {
  if (
    pathname === "/_next/image" ||
    pathname.startsWith("/_next/image/") ||
    pathname === "/_next/static" ||
    pathname.startsWith("/_next/static/") ||
    pathname === "/assets" ||
    pathname.startsWith("/assets/") ||
    pathname === "/fonts" ||
    pathname.startsWith("/fonts/")
  ) {
    return true;
  }

  if (STAGING_STATIC_EXACT.has(pathname)) {
    return true;
  }

  // Autres fichiers à la racine de public/ (logo, icône). Pas les routes
  // applicatives, même si elles ont une extension.
  const nested = pathname.indexOf("/", 1);
  if (nested !== -1) {
    return false;
  }

  return /\.(?:png|jpe?g|gif|webp|avif|svg|ico|ttf|otf|woff2?)$/i.test(pathname);
}

// Le webhook Stripe ne peut pas envoyer le basic auth. La route vérifie
// elle-même la signature Stripe, donc elle reste sûre sans mot de passe.
const STAGING_PUBLIC_API = new Set(["/api/pdf-prets/webhook"]);

export async function proxy(request: NextRequest) {
  if (
    !isStagingStaticAsset(request.nextUrl.pathname) &&
    !STAGING_PUBLIC_API.has(request.nextUrl.pathname)
  ) {
    const basicAuthResponse = stagingBasicAuthResponse(request);
    if (basicAuthResponse) {
      return basicAuthResponse;
    }
  }

  const { pathname } = request.nextUrl;

  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  const session = token ? await verifySessionToken(token) : null;
  const isTeacherNetwork = session?.role === "teacher" || session?.role === "admin";
  const loginPath = canonicalLoginPath(pathname);
  if (loginPath) {
    const url = new URL(loginPath, request.url);
    url.search = request.nextUrl.search;
    return NextResponse.redirect(url);
  }

  // ── Pages login / register ──────────────────────────────────────────────────
  // Un compte déjà connecté rejoint son atelier (navigation normale seulement).
  // Une prefetch RSC de /teacher/login ne doit pas être redirigée, sinon Next
  // affiche un 404 du type login?_rsc=... dans la console.
  if (pathname === TEACHER_LOGIN_PATH || pathname === "/teacher/register") {
    const isRsc = isNextRscRequest({
      searchParams: request.nextUrl.searchParams,
      headers: request.headers,
    });
    if (session && shouldRedirectLoggedInLoginPage(isRsc)) {
      return NextResponse.redirect(new URL("/teacher/packs", request.url));
    }
    return NextResponse.next();
  }

  // ── Atelier personnel ───────────────────────────────────────────────────────
  // Ouvert à tout compte connecté (parent, enseignant, admin).
  // Le réseau enseignant (vérification, contacts, notifications) reste filtré.
  if (pathname.startsWith("/teacher/")) {
    if (!session) {
      return NextResponse.redirect(new URL("/teacher/login", request.url));
    }
    const networkOnly =
      pathname.startsWith("/teacher/verification") ||
      pathname.startsWith("/teacher/contacts") ||
      pathname.startsWith("/teacher/notifications");
    if (networkOnly && !isTeacherNetwork) {
      return NextResponse.redirect(new URL("/teacher/packs", request.url));
    }
    return NextResponse.next();
  }

  // ── Admin forum ─────────────────────────────────────────────────────────────
  if (pathname.startsWith("/forum/admin")) {
    if (session?.role !== "admin") {
      return NextResponse.redirect(new URL("/forum", request.url));
    }
    return NextResponse.next();
  }

  // ── Création de sujet forum ─────────────────────────────────────────────────
  // Réservée aux comptes enseignant et admin. La lecture du forum reste ouverte.
  if (pathname === "/forum/new") {
    if (!session) {
      return NextResponse.redirect(new URL("/teacher/login", request.url));
    }
    if (!isTeacherNetwork) {
      return NextResponse.redirect(new URL("/forum", request.url));
    }
    return NextResponse.next();
  }

  return NextResponse.next();
}

export const config = {
  // Mêmes dossiers que isStagingStaticAsset. Les fichiers image ou police
  // posés à la racine de public/ sont exclus dans la fonction, au cas où
  // ce motif les laisse passer. Les pages et /api restent couvertes.
  // /api/admin/pdf-prets est exclu : le proxy met les corps en tampon et les
  // tronque au-delà de proxyClientMaxBodySize (12 Mo), or un PDF admin peut
  // faire 80 Mo. Ces routes vérifient elles-mêmes le basic auth du site de test
  // (requireAdmin) et plafonnent leur corps en flux (lib/http/body-size.ts).
  matcher: [
    "/((?!_next/static|_next/image|assets/|fonts/|api/admin/pdf-prets|favicon.ico|icon.png|icon.svg|apple-icon.png|apple-touch-icon.png|apple-touch-icon-precomposed.png).*)",
  ],
};

export const TEACHER_LOGIN_PATH = "/teacher/login";

export function canonicalLoginPath(pathname: string) {
  if (pathname === "/login" || pathname === "/login/") {
    return TEACHER_LOGIN_PATH;
  }
  return null;
}

export function isNextRscRequest(input: {
  searchParams?: { has(name: string): boolean };
  headers?: { get(name: string): string | null };
}) {
  if (input.searchParams?.has("_rsc")) {
    return true;
  }

  const headers = input.headers;
  if (!headers) {
    return false;
  }

  return headers.get("rsc") === "1" || headers.get("next-router-prefetch") === "1";
}

// Une prefetch RSC de la page de connexion, pour un compte déjà connecté,
// ne doit pas être redirigée vers l'atelier : Next interprète alors la
// réponse comme un 404 (login?_rsc=...).
export function shouldRedirectLoggedInLoginPage(isRscRequest: boolean) {
  return !isRscRequest;
}
